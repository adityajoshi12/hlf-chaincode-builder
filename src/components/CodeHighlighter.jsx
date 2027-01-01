import { useMemo, useEffect, useRef } from 'react';
import Prism from 'prismjs';
import 'prismjs/components/prism-go';
import 'prismjs/components/prism-typescript';
import 'prismjs/components/prism-json';
import 'prismjs/components/prism-docker';
import 'prismjs/components/prism-markdown';
import 'prismjs/components/prism-bash';

function resolvePrismGrammar(language) {
  switch (language) {
    case 'go':
      return { grammar: Prism.languages.go, lang: 'go' };
    case 'typescript':
      return { grammar: Prism.languages.typescript, lang: 'typescript' };
    case 'json':
      return { grammar: Prism.languages.json, lang: 'json' };
    case 'docker':
      return { grammar: Prism.languages.docker, lang: 'docker' };
    case 'markdown':
      return { grammar: Prism.languages.markdown, lang: 'markdown' };
    default:
      return { grammar: null, lang: 'text' };
  }
}

export default function CodeHighlighter({ code = '', language = 'go', highlightRange = null }) {
  const containerRef = useRef(null);
  const firstHighlightedRef = useRef(null);

  const highlightedLines = useMemo(() => {
    const rawLines = code.split('\n');
    const { grammar, lang } = resolvePrismGrammar(language);
    return rawLines.map((line) => {
      if (!grammar) {
        return line
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');
      }
      return Prism.highlight(line, grammar, lang);
    });
  }, [code, language]);

  const startLine = highlightRange?.startLine ?? null;
  const endLine = highlightRange?.endLine ?? null;

  useEffect(() => {
    if (startLine !== null && firstHighlightedRef.current) {
      firstHighlightedRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }, [startLine, endLine]);

  return (
    <div
      ref={containerRef}
      className="h-full w-full overflow-auto bg-[#0d1117] text-gray-200 font-mono text-xs leading-5"
    >
      <table className="w-full border-collapse">
        <tbody>
          {highlightedLines.map((htmlLine, idx) => {
            const lineNum = idx + 1;
            const isHighlighted =
              highlightRange &&
              lineNum >= highlightRange.startLine &&
              lineNum <= highlightRange.endLine;
            const isFirstHighlighted = highlightRange && lineNum === highlightRange.startLine;

            return (
              <tr
                key={lineNum}
                ref={isFirstHighlighted ? firstHighlightedRef : null}
                className={
                  isHighlighted
                    ? 'bg-indigo-500/20 border-l-2 border-indigo-400'
                    : 'hover:bg-white/[0.03]'
                }
              >
                <td className="select-none text-right pr-3 pl-3 py-0 text-gray-500 w-10 align-top">
                  {lineNum}
                </td>
                <td
                  className="pr-4 py-0 whitespace-pre"
                  dangerouslySetInnerHTML={{ __html: htmlLine || ' ' }}
                />
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
