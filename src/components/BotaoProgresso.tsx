"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Botão que, enquanto `ocupado`, vai enchendo (progresso estimado) e, ao terminar, mostra "Pronto ✓" por 1,5 s.
 * Com `falhou`, volta ao texto normal sem o ✓ (a mensagem de erro fica por conta da tela).
 */
export function BotaoProgresso({
  ocupado, falhou = false, rotulo, rotuloOcupado, rotuloPronto = "Pronto ✓", className, style, disabled, title, onClick,
}: {
  ocupado: boolean; falhou?: boolean; rotulo: React.ReactNode; rotuloOcupado?: React.ReactNode; rotuloPronto?: React.ReactNode;
  className?: string; style?: React.CSSProperties; disabled?: boolean; title?: string; onClick?: () => void;
}) {
  const [fase, setFase] = useState<"parado" | "ocupado" | "pronto">("parado");
  const [pct, setPct] = useState(0);
  const falhouRef = useRef(falhou);
  falhouRef.current = falhou;

  useEffect(() => {
    if (ocupado) {
      setFase("ocupado"); setPct(4);
      const t0 = performance.now();
      const id = setInterval(() => setPct(Math.min(92, 100 * (1 - Math.exp(-(performance.now() - t0) / 2500)))), 120);
      return () => clearInterval(id);
    }
    if (fase === "ocupado") {
      if (falhouRef.current) { setFase("parado"); setPct(0); return; }
      setPct(100); setFase("pronto");
      const id = setTimeout(() => { setFase("parado"); setPct(0); }, 1500);
      return () => clearTimeout(id);
    }
  }, [ocupado]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <button type="button" className={`${className ?? ""} btn-prog`} style={style} title={title} onClick={onClick} disabled={disabled || ocupado}>
      <i className="btn-prog-fill" style={{ width: fase === "parado" ? 0 : `${pct}%`, opacity: fase === "pronto" ? 0 : undefined }} />
      <span style={{ position: "relative" }}>{fase === "ocupado" ? rotuloOcupado ?? rotulo : fase === "pronto" ? rotuloPronto : rotulo}</span>
    </button>
  );
}
