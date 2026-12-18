import React, { useEffect, useRef } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";

interface KatexMathProps {
  latex: string;
  displayMode?: boolean;
  className?: string;
}

export const KatexMath: React.FC<KatexMathProps> = ({
  latex,
  displayMode = false,
  className = "",
}) => {
  const containerRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    katex.render(latex, containerRef.current, {
      displayMode,
      throwOnError: false,
      strict: false,
    });
  }, [latex, displayMode]);

  return <span ref={containerRef} className={className} />;
};
