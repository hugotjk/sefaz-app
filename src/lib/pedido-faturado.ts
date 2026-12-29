import { prisma } from "@/lib/db";

const norm = (s: string | null | undefined) => String(s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
/** Dubs/Thug: o código da NF termina com 2 dígitos de tamanho. Os demais ficam como vierem. */
const TAM_COD: Record<string, string> = { "02": "PP", "03": "P", "04": "M", "05": "G", "06": "GG", "07": "GGG" };
const DIA = 86400000;

export interface FatProduto {
  id: string; ref: string; descricao: string | null; cor: string | null;
  pedido: number; faturado: number;
  porTamanho: Record<string, { pedido: number; fat: number }>;
  porLoja: Record<string, { pedido: number; fat: number }>;
  cadastro: "ok" | "sem" | "parcial";
}
export interface FatResultado {
  entrega: string | null;
  resumo: { pedido: number; faturado: number; falta: number; refsFaturadas: number; refsTotal: number };
  antecipadas: { notas: number; primeira: string | null; numeros: string[] } | null;
  produtos: FatProduto[];
  semPedido: { codigo: string; descricao: string; qtd: number; temCadastro: boolean }[];
  lojasSemVinculo: string[]; // lojas do pedido que não achei no cadastro de lojas (faturado delas só entra no total)
  faturadoSemLoja: number;
}

export async function calcularFaturado(pedidoId: string): Promise<FatResultado | null> {
  const ped = await prisma.pedido.findUnique({
    where: { id: pedidoId },
    include: { produtos: { include: { qtds: { select: { loja: true, tamanhos: true, total: true } } } } },
  });
  if (!ped) return null;

  // --- produtos comprados e índices de busca
  const comprados = ped.produtos.filter((p) => p.qtds.some((q) => q.total > 0));
  const porRef = new Map<string, (typeof comprados)[number]>();
  const porEan = new Map<string, { p: (typeof comprados)[number]; tam: string }>();
  for (const p of comprados) {
    porRef.set(norm(p.ref), p);
    const eans = ((p.extras as any)?.eans ?? {}) as Record<string, string>;
    for (const [tam, ean] of Object.entries(eans)) if (ean) porEan.set(String(ean).replace(/\D/g, ""), { p, tam });
  }
  const lojasPedido: string[] = Array.from(new Set<string>(comprados.flatMap((p) => p.qtds.map((q) => q.loja as string))));
  const lojaNorm = new Map<string, string>(lojasPedido.map((l) => [l, norm(l)] as [string, string]));

  const acc = new Map<string, FatProduto>();
  for (const p of comprados) {
    const f: FatProduto = { id: p.id, ref: p.ref, descricao: p.descricao, cor: p.cor, pedido: 0, faturado: 0, porTamanho: {}, porLoja: {}, cadastro: "sem" };
    for (const q of p.qtds) {
      f.pedido += q.total;
      (f.porLoja[q.loja] ??= { pedido: 0, fat: 0 }).pedido += q.total;
      for (const [t, v] of Object.entries(q.tamanhos as Record<string, number>)) (f.porTamanho[t] ??= { pedido: 0, fat: 0 }).pedido += v;
    }
    acc.set(p.id, f);
  }

  // --- notas: modelo parecido OU EAN do pedido, a partir de 120 dias antes da entrega
  const entrega = ped.dataPedido ?? null;
  const desde = new Date((entrega ?? new Date("2000-01-01")).getTime() - (entrega ? 120 * DIA : 0));
  const primeira = ped.modelo.trim().split(/\s+/)[0];
  const filtrosModelo: any[] = [{ modeloIdentificado: { contains: ped.modelo.trim(), mode: "insensitive" } }];
  if (primeira.length >= 4) filtrosModelo.push({ modeloIdentificado: { contains: primeira, mode: "insensitive" } });
  const eansLista = [...porEan.keys()];
  const itens = await prisma.notaItem.findMany({
    where: { note: { status: "AUTORIZADA", dataEmissao: { gte: desde } }, OR: [...filtrosModelo, ...(eansLista.length ? [{ ean: { in: eansLista } }] : [])] },
    select: { codigoProduto: true, descricao: true, ean: true, quantidade: true, temCadastro: true, referenciaFornecedorIdentificada: true,
      note: { select: { cnpjDestino: true, dataEmissao: true, numero: true } } },
    take: 60000,
  });

  // --- loja do pedido <- CNPJ destino da nota (pelo cadastro de lojas)
  const cnpjs = Array.from(new Set(itens.map((i) => i.note.cnpjDestino)));
  const refsLoja = cnpjs.length ? await prisma.lojaReferencia.findMany({ where: { cnpj: { in: cnpjs } }, select: { cnpj: true, loja: true } }) : [];
  const lojaDoCnpj = new Map<string, string>();
  for (const r of refsLoja) {
    const n = norm(r.loja);
    const hit = lojasPedido.find((l) => lojaNorm.get(l) === n) ?? lojasPedido.find((l) => { const x = lojaNorm.get(l)!; return n.length >= 3 && x.length >= 3 && (x.includes(n) || n.includes(x)); });
    if (hit) lojaDoCnpj.set(r.cnpj, hit);
  }

  const cadOk = new Set<string>(); const semPedido = new Map<string, { codigo: string; descricao: string; qtd: number; temCadastro: boolean }>();
  const antecip = new Map<string, Date>(); let faturadoSemLoja = 0; const refsComFat = new Set<string>();
  for (const it of itens) {
    const qtd = Number(it.quantidade);
    let alvo: { p: (typeof comprados)[number]; tam: string } | undefined;
    const e = it.ean ? it.ean.replace(/\D/g, "") : "";
    if (e && porEan.has(e)) alvo = porEan.get(e);
    if (!alvo) {
      const c2 = norm(it.codigoProduto); const c1 = norm(it.referenciaFornecedorIdentificada);
      if (c1 && porRef.has(c1)) alvo = { p: porRef.get(c1)!, tam: "" };
      for (let k = 0; !alvo && k <= 3 && c2.length - k >= 4; k++) {
        const pre = c2.slice(0, c2.length - k);
        if (porRef.has(pre)) { const suf = c2.slice(pre.length); alvo = { p: porRef.get(pre)!, tam: TAM_COD[suf] ?? suf }; }
      }
    }
    if (!alvo) {
      if (it.note.dataEmissao && entrega && it.note.dataEmissao < entrega) continue; // sem pedido só olha depois da entrega
      const cod = it.referenciaFornecedorIdentificada || it.codigoProduto;
      const x = semPedido.get(cod) ?? { codigo: cod, descricao: it.descricao, qtd: 0, temCadastro: it.temCadastro };
      x.qtd += qtd; semPedido.set(cod, x); continue;
    }
    const f = acc.get(alvo.p.id)!;
    f.faturado += qtd; refsComFat.add(alvo.p.id);
    if (alvo.tam) (f.porTamanho[alvo.tam] ??= { pedido: 0, fat: 0 }).fat += qtd;
    const loja = lojaDoCnpj.get(it.note.cnpjDestino);
    if (loja) (f.porLoja[loja] ??= { pedido: 0, fat: 0 }).fat += qtd; else faturadoSemLoja += qtd;
    if (it.temCadastro) cadOk.add(alvo.p.id);
    if (entrega && it.note.dataEmissao && it.note.dataEmissao < entrega && it.note.numero) antecip.set(it.note.numero, it.note.dataEmissao);
  }

  // --- cadastro: nota com cadastro OU produto no PDV com a mesma referência (ou EAN da variação, p/ adidas)
  const refsNorm = [...porRef.keys()];
  const noPdv = new Set<string>();
  if (refsNorm.length) {
    const r = await prisma.$queryRawUnsafe<{ n: string }[]>(
      `SELECT DISTINCT upper(regexp_replace("referenciaFornecedor", '[^A-Za-z0-9]', '', 'g')) AS n FROM "Produto"
        WHERE "referenciaFornecedor" IS NOT NULL AND upper(regexp_replace("referenciaFornecedor", '[^A-Za-z0-9]', '', 'g')) = ANY($1::text[])`, refsNorm);
    r.forEach((x) => noPdv.add(x.n));
  }
  const eansPdv = new Set<string>();
  if (eansLista.length) (await prisma.variacaoProduto.findMany({ where: { ean: { in: eansLista } }, select: { ean: true } })).forEach((v) => v.ean && eansPdv.add(v.ean.replace(/\D/g, "")));
  for (const p of comprados) {
    const f = acc.get(p.id)!;
    const eans = Object.values(((p.extras as any)?.eans ?? {}) as Record<string, string>).map((x) => String(x).replace(/\D/g, "")).filter(Boolean);
    if (eans.length) { const n = eans.filter((x) => eansPdv.has(x)).length; f.cadastro = n === eans.length ? "ok" : n === 0 && !cadOk.has(p.id) ? "sem" : "parcial"; }
    else f.cadastro = cadOk.has(p.id) || noPdv.has(norm(p.ref)) ? "ok" : "sem";
  }

  const produtos = [...acc.values()].sort((a, b) => a.ref.localeCompare(b.ref, "pt-BR", { numeric: true }));
  const pedidoTot = produtos.reduce((a, p) => a + p.pedido, 0), fatTot = produtos.reduce((a, p) => a + p.faturado, 0);
  const falta = produtos.reduce((a, p) => a + Math.max(0, p.pedido - p.faturado), 0);
  const nums = [...antecip.entries()].sort((a, b) => a[1].getTime() - b[1].getTime());
  return {
    entrega: entrega ? entrega.toISOString().slice(0, 10) : null,
    resumo: { pedido: pedidoTot, faturado: fatTot, falta, refsFaturadas: refsComFat.size, refsTotal: produtos.length },
    antecipadas: nums.length ? { notas: nums.length, primeira: nums[0][1].toISOString().slice(0, 10), numeros: nums.slice(0, 8).map((x) => x[0]) } : null,
    produtos,
    semPedido: [...semPedido.values()].sort((a, b) => b.qtd - a.qtd).slice(0, 60),
    lojasSemVinculo: lojasPedido.filter((l: string) => !Array.from(lojaDoCnpj.values()).includes(l)),
    faturadoSemLoja,
  };
}
