import { PRECOS_OAKLEY } from "@/lib/oakley-base";
import { PRECOS_ADIDAS } from "@/lib/adidas-base";

/** Regras de preço por modelo — usadas no cadastro (planilha) e na Conferência de MKP. */

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");
const norm = (s: string | null | undefined) => semAcento(s ?? "").toUpperCase();

export function arred2(v: number) {
  return Math.round(v * 100) / 100;
}

/** Arredonda para o valor mais próximo que termina em 9,99 (mínimo 9,99). */
export function fim999(v: number) {
  if (v <= 9.99) return 9.99;
  const k = Math.round((v - 9.99) / 10);
  return arred2(k * 10 + 9.99);
}

/** Menor valor terminado em 9,99 que seja >= v (markup mínimo garantido). */
export function teto999(v: number) {
  if (v <= 9.99) return 9.99;
  const k = Math.ceil((v - 9.99) / 10 - 1e-9);
  return arred2(k * 10 + 9.99);
}

/**
 * Arredonda para o valor mais próximo terminado em 4,99 ou 9,99 (4,99; 9,99; 14,99; 19,99...).
 * Usado em produto muito barato, onde pular de 9,99 em 9,99 distorce o markup.
 */
export function fim499(v: number) {
  if (v <= 4.99) return 4.99;
  const k = Math.round((v - 4.99) / 5);
  return arred2(k * 5 + 4.99);
}

/** Abaixo disso o produto é "muito barato" e o preço termina em 4,99 ou 9,99 (Allmix, Kit Club). */
const LIMITE_MUITO_BARATO = 30;
function fimBarato(v: number) {
  return v < LIMITE_MUITO_BARATO ? fim499(v) : fim999(v);
}

const MULT_FIXO: Record<string, number> = { HURLEY: 2.9, "RIP CURL": 2.4, "NEW BALANCE": 2.3, BRAZILINE: 2.35, "BETEL FLA": 2.4, "STARTER FLA": 2.4, COIMBRA: 2.5, PUMA: 2.41 };

/** Adidas e Adidas Fla: o preço certo é o RRP da base da Adidas (artigo = referência). */
const ehAdidas = (m: string) => m === "ADIDAS" || m === "ADIDAS FLA";
const precoAdidas = (ref: string | null | undefined): number | null => {
  const r = norm(ref).replace(/\s+/g, "");
  return PRECOS_ADIDAS[r] ?? PRECOS_ADIDAS[r.slice(0, 6)] ?? null;
};

/** O modelo tem regra de preço (Preço 3) ensinada? */
export function modeloTemRegraDePreco(modelo: string | null | undefined): boolean {
  const m = norm(modelo);
  return (
    m === "ME LEVA FARM" ||
    m.includes("KENNER") ||
    m.includes("REDLEY") ||
    m === "OAKLEY" ||
    m === "HAVAIANAS" ||
    m === "ALLMIX" ||
    ehAdidas(m) ||
    m in MULT_FIXO
  );
}

export interface PrecosModelo {
  preco1: number | null; // custo da nota (bruto)
  preco2: number | null; // custo total (desconto, IPI e ST)
  preco3: number | null; // preço de venda esperado
  multiplicador: number | null; // markup efetivamente aplicado sobre o Preço 2
}

/**
 * Preço 1/2/3 a partir do custo unitário da nota (`custoUn`) e do custo total
 * unitário (`custoTotUn` = valor - desconto + IPI + ST, por unidade). Os cálculos
 * usam o valor cheio; só no fim arredonda para 2 casas.
 */
export function calcularPrecosModelo(a: {
  modelo: string | null | undefined;
  emitente: string | null | undefined;
  referencia: string | null | undefined;
  descricao?: string | null;
  custoUn: number;
  custoTotUn: number | null;
}): PrecosModelo {
  const modeloU = norm(a.modelo);
  const ehKennerRedley = modeloU.includes("KENNER") || modeloU.includes("REDLEY");
  let preco1: number | null = a.custoUn;
  let preco2: number | null = a.custoTotUn;
  let preco3: number | null = null; // markup do modelo ainda não aprendido
  if (modeloU === "ME LEVA FARM") {
    // Faturado pela CIDADE MARAVILHOSA: Preço 1 = NF e Preço 2 = custo+impostos-desconto
    // (sem multiplicar); nos demais fornecedores os dois levam x1,50.
    const fator = norm(a.emitente).includes("CIDADE MARAVILHOSA") ? 1 : 1.5;
    preco1 = a.custoUn * fator;
    preco2 = a.custoTotUn == null ? null : a.custoTotUn * fator;
    preco3 = preco2 == null ? null : fim999(preco2 * 2.2);
  } else if (ehKennerRedley && preco2 != null) {
    // Times (Flamengo, Fluminense, Botafogo, Vasco): x2,30 (pode dar 2,31 por causa do ,99).
    // Demais: x2,5 ou x2,55, o que ficar mais perto de um valor terminado em 9,99.
    const ehTime = /\b(FLAMENGO|FLUMINENSE|BOTAFOGO|VASCO|FLA|FLU)\b/.test(norm(a.descricao));
    if (ehTime) {
      preco3 = fim999(preco2 * 2.3);
      return {
        preco1: arred2(preco1),
        preco2: arred2(preco2),
        preco3: arred2(preco3),
        multiplicador: 2.3,
      };
    }
    const cand = [preco2 * 2.5, preco2 * 2.55].map((v) => ({ v, f: fim999(v) }));
    cand.sort((x, y) => Math.abs(x.v - x.f) - Math.abs(y.v - y.f));
    preco3 = cand[0].f;
  }
  if (modeloU === "OAKLEY") {
    // Preço 3: "PDV R$" da planilha da Oakley (estilo = 9 primeiros caracteres); sem o
    // estilo, markup sobre o Preço 2 (roupa FOA x2,72; calçado/óculos FOF x2,45). Termina em ,99.
    const estilo = norm(a.referencia).replace(/\s+/g, "").slice(0, 9);
    const tabela = PRECOS_OAKLEY[estilo];
    if (tabela != null) preco3 = fim999(tabela);
    else if (preco2 != null) {
      const m = estilo.startsWith("FOA") ? 2.72 : estilo.startsWith("FOF") ? 2.45 : 0;
      if (m) preco3 = fim999(preco2 * m);
    }
  }
  if (ehAdidas(modeloU)) {
    const rrp = precoAdidas(a.referencia);
    if (rrp != null) preco3 = rrp;
  }
  if (modeloU === "ALLMIX" && preco2 != null) {
    // Markup médio 2,50 sobre o Preço 2, terminando em 9,99 (em 4,99 quando muito barato).
    return { preco1: arred2(preco1 ?? 0), preco2: arred2(preco2), preco3: arred2(fimBarato(preco2 * 2.5)), multiplicador: 2.5 };
  }
  if (modeloU === "HAVAIANAS" && preco2 != null) {
    // Markup mínimo de 2,2 sobre o Preço 2, sempre terminando em 9,99 (arredonda para cima).
    return { preco1: arred2(preco1 ?? 0), preco2: arred2(preco2), preco3: arred2(teto999(preco2 * 2.2)), multiplicador: 2.2 };
  }
  const mult = MULT_FIXO[modeloU] ?? 0;
  if (mult && preco2 != null) preco3 = fim999(preco2 * mult);
  return {
    preco1: preco1 == null ? null : arred2(preco1),
    preco2: preco2 == null ? null : arred2(preco2),
    preco3: preco3 == null ? null : arred2(preco3),
    multiplicador: mult || null,
  };
}

function temPalavra(texto: string, palavras: string[]): boolean {
  const t = ` ${norm(texto).replace(/[^A-Z0-9]+/g, " ")} `;
  return palavras.some((p) => t.includes(` ${p} `));
}

/**
 * Preço 4 (Off Rio): 0 para o que não é Flamengo/Fluminense. Fla/Flu: Preço 3 + 10%
 * (Adidas e Puma repetem o Preço 3); em branco (null) enquanto o Preço 3 não existe.
 */
export function calcularPreco4(modelo: string | null | undefined, texto: string, preco3: number | null): number | null {
  const modeloU = norm(modelo).trim();
  // Kit Club e Allmix: Off Rio = Preço 3 x 1,10 arredondado para 9,99 (Allmix: 4,99 se muito barato).
  // O arredondamento nunca pode deixar o Off Rio igual ou abaixo do Preço 3: sobe um degrau (10, ou 5 se barato).
  if (modeloU === "KIT CLUB" || modeloU === "ALLMIX") {
    if (preco3 == null) return null;
    const barato = modeloU === "ALLMIX" && preco3 * 1.1 < LIMITE_MUITO_BARATO;
    const off = modeloU === "ALLMIX" ? fimBarato(preco3 * 1.1) : fim999(preco3 * 1.1);
    return off > preco3 ? off : arred2(preco3 + (barato ? 5 : 10));
  }
  if (!temPalavra(`${texto} ${modelo ?? ""}`, ["FLAMENGO", "FLA", "CRF", "FLUMINENSE", "FLU"])) return 0;
  if (preco3 == null) return null;
  if (modeloU === "PUMA" || modeloU.includes("ADIDAS")) return preco3;
  return arred2(preco3 * 1.1);
}
