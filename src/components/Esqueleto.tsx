/** Linhas cinzas piscando no lugar do texto "Carregando…" (a tela parece mais rápida e mantém o espaço do conteúdo). */
export function Esqueleto({ linhas = 6, altura = 18 }: { linhas?: number; altura?: number }) {
  return (
    <div className="sk-wrap" role="status" aria-label="Carregando">
      {Array.from({ length: linhas }, (_, i) => (
        <div key={i} className="sk-linha" style={{ height: altura, width: `${[100, 94, 98, 88, 96, 90][i % 6]}%` }} />
      ))}
    </div>
  );
}

/** Linhas de esqueleto para dentro de uma <tbody>. */
export function EsqueletoTabela({ colunas, linhas = 6 }: { colunas: number; linhas?: number }) {
  return (
    <>
      {Array.from({ length: linhas }, (_, i) => (
        <tr key={i} aria-hidden="true">
          <td colSpan={colunas} style={{ padding: "9px 8px" }}><div className="sk-linha" style={{ height: 16, width: `${[100, 95, 98, 90][i % 4]}%` }} /></td>
        </tr>
      ))}
    </>
  );
}
