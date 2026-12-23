"use client";

import { useRef, useState } from "react";

const norm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/**
 * Campo de observação com sugestões das observações já usadas.
 * Digite "adr" e aparecem "Enviado para Adriana P." / "Enviado para Adriana D."; ↓ escolhe, Enter ou Tab preenche, Esc fecha.
 * Salva ao sair do campo (ou ao aceitar uma sugestão).
 */
export function CampoObs({
  valorInicial, sugestoes, onSalvar, placeholder = "obs.", maxLength = 300, style,
}: {
  valorInicial: string; sugestoes: string[]; onSalvar: (valor: string) => void; placeholder?: string; maxLength?: number; style?: React.CSSProperties;
}) {
  const [valor, setValor] = useState(valorInicial);
  const [aberto, setAberto] = useState(false);
  const [sel, setSel] = useState(-1);
  const [pos, setPos] = useState<{ top: number; left: number; w: number } | null>(null);
  const salvo = useRef(valorInicial);
  const ref = useRef<HTMLInputElement>(null);

  const t = norm(valor.trim());
  const lista = t
    ? sugestoes.filter((s) => norm(s) !== t && norm(s).includes(t)).sort((a, b) => {
        const pa = norm(a).split(/\s+/).some((w) => w.startsWith(t)) ? 0 : 1;
        const pb = norm(b).split(/\s+/).some((w) => w.startsWith(t)) ? 0 : 1;
        return pa - pb; // empate: mantém a ordem recebida (mais usadas primeiro)
      }).slice(0, 6)
    : [];
  const mostrar = aberto && lista.length > 0;

  function abrir() {
    const r = ref.current?.getBoundingClientRect();
    if (r) setPos({ top: r.bottom + 2, left: r.left, w: Math.max(r.width, 240) });
    setAberto(true);
  }
  function gravar(v: string) {
    const limpo = v.trim();
    if (limpo !== salvo.current) { salvo.current = limpo; onSalvar(limpo); }
  }
  function aceitar(s: string) {
    setValor(s); setAberto(false); setSel(-1); gravar(s);
  }

  return (
    <>
      <input ref={ref} value={valor} placeholder={placeholder} maxLength={maxLength} autoComplete="off" style={style}
        role="combobox" aria-expanded={mostrar} aria-autocomplete="list"
        onChange={(e) => { setValor(e.target.value); setSel(-1); abrir(); }}
        onFocus={() => { if (valor.trim()) abrir(); }}
        onBlur={() => { setAberto(false); setSel(-1); gravar(valor); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && mostrar) { e.preventDefault(); setSel((i) => (i + 1) % lista.length); }
          else if (e.key === "ArrowUp" && mostrar) { e.preventDefault(); setSel((i) => (i <= 0 ? lista.length - 1 : i - 1)); }
          else if ((e.key === "Enter" || e.key === "Tab") && mostrar && sel >= 0) { e.preventDefault(); aceitar(lista[sel]); }
          else if (e.key === "Enter") { (e.target as HTMLInputElement).blur(); }
          else if (e.key === "Escape") { setAberto(false); setSel(-1); }
        }} />
      {mostrar && pos && (
        <ul role="listbox" style={{
          position: "fixed", top: pos.top, left: pos.left, width: pos.w, zIndex: 80, margin: 0, padding: 4, listStyle: "none",
          background: "var(--panel)", border: "1px solid var(--border)", borderRadius: 8, boxShadow: "0 6px 18px rgba(0,0,0,.14)", fontSize: 13,
        }}>
          {lista.map((s, i) => (
            <li key={s} role="option" aria-selected={i === sel}
              onMouseDown={(e) => { e.preventDefault(); aceitar(s); }} onMouseEnter={() => setSel(i)}
              style={{ padding: "5px 8px", borderRadius: 6, cursor: "pointer", background: i === sel ? "var(--panel-2)" : "transparent" }}>
              {s}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
