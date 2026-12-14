/**
 * Regras da Next Eleven (modelo "Texneo+").
 *
 * Descrição da nota: "<PEÇA> ... / <COR> / <TAMANHO>"  (ex.: "T SHIRT MC ... CRF / PRETO C/ VERMELHO / 8").
 * - A referência é o código da nota INTEIRO (inclui ".1", ".2"...): "CRF40.1" é uma referência, "CRF40" é outra.
 * - Cores diferentes usam o MESMO código na nota; por isso a cor faz parte da conferência de cadastro.
 */

export const MODELO_TEXNEO = "TEXNEO+";
export const FORNECEDOR_NEXT_ELEVEN = "NEXT ELEVEN GESTAO DE MARCAS LTDA";

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");
const up = (s: string | null | undefined) => semAcento(s ?? "").toUpperCase();

export const ehTexneo = (modelo: string | null | undefined) => up(modelo).trim() === MODELO_TEXNEO;

/** Trecho da cor: o que fica entre as duas últimas barras " / ". null se a descrição não segue o padrão. */
export function corBrutaNextEleven(descricao: string | null | undefined): string | null {
  const partes = (descricao ?? "").split(/\s\/\s/).map((p) => p.trim());
  if (partes.length < 3) return null;
  return partes[partes.length - 2] || null;
}

// Palavras que a nota acrescenta depois da cor e que não fazem parte dela ("PRETO RELEVO ARMY3D").
// FLAMENGO: a nota diz "VERMELHO FLAMENGO" e o PDV cadastra só "VERMELHO".
const EXTRA_COR = /^(RELEVO|JACQUARD\w*|\w*3D|FLAMENGO)$/;
const FEMININO: Record<string, string> = { PRETA: "PRETO", BRANCA: "BRANCO", VERMELHA: "VERMELHO", AZULA: "AZUL" };

/** Palavras (normalizadas) que formam a cor: "PRETO/VERMELHO" -> ["PRETO","VERMELHO"]. */
export function tokensCor(cor: string | null | undefined): string[] {
  const toks = up(cor)
    .replace(/\bC\//g, " ")
    .split(/[^A-Z0-9]+/)
    .filter(Boolean)
    .filter((t) => t !== "C" && t !== "COM" && t !== "E" && !EXTRA_COR.test(t))
    .map((t) => FEMININO[t] ?? t);
  return [...new Set(toks)].sort();
}

/** Chave de comparação da cor: sem acento/pontuação, sem palavras extras, feminino→masculino, tokens ordenados. */
export function chaveCor(cor: string | null | undefined): string {
  return tokensCor(cor).join(""); // "OFF WHITE" e "OFFWHITE" viram a mesma chave
}

/**
 * Produto JÁ cadastrado no PDV com cor composta ("PRETO/VERMELHO") enquanto a nota traz só uma das
 * cores ("PRETO"): vale como cadastrado quando a referência tem UMA única cor no PDV (nenhum outro
 * produto da referência disputa a cor) e todas as palavras da cor da nota estão na cor do PDV.
 * O cadastro NOVO continua usando a cor da nota (corParaCadastro).
 */
export function corCompostaCobre(corNota: string | null | undefined, coresPdv: Iterable<string | null | undefined>): boolean {
  const cores = [...coresPdv].filter((c): c is string => !!c && chaveCor(c) !== "");
  const unicas = new Set(cores.map((c) => chaveCor(c)));
  if (unicas.size !== 1) return false;
  const nota = tokensCor(corNota);
  const pdv = new Set(tokensCor(cores[0]));
  return nota.length > 0 && nota.every((t) => pdv.has(t));
}

/** Chave da cor a partir da descrição da nota ("" se não achar). */
export function chaveCorDaNota(descricao: string | null | undefined): string {
  const c = corBrutaNextEleven(descricao);
  return c ? chaveCor(c) : "";
}

/** Cor para o cadastro: o trecho da cor da nota, sem palavras extras, no formato do PDV (PRETO/VERMELHO). */
export function corParaCadastro(descricao: string | null | undefined): string {
  const c = corBrutaNextEleven(descricao);
  if (!c) return "";
  return up(c)
    .split(/\s+/)
    .filter((t) => !EXTRA_COR.test(t))
    .join(" ")
    .replace(/\s*\bC\/\s*/g, "/")
    .replace(/\s+/g, " ")
    .trim();
}

/** Tamanho infantil numérico (4 a 16) ganha "A" no PDV: 4 -> 4A. Tamanhos 1–3 e letras ficam como estão. */
export function tamanhoNextEleven(tam: string | null): string | null {
  if (!tam) return tam;
  const t = tam.trim().toUpperCase();
  if (/^\d{1,2}$/.test(t)) {
    const n = parseInt(t, 10);
    if (n >= 4 && n <= 16) return `${n}A`;
  }
  return tam;
}
