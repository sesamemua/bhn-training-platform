import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

/** Review context stays separate from the document and its anchored feedback. */
export function ReviewNotes({ children }: { children: string }) {
  return (
    <div data-review-notes className="min-w-0 space-y-2 break-words text-[14px] leading-relaxed text-muted">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        components={{
          h1: ({ children }) => <h3 className="mt-4 text-[22px] font-bold leading-tight text-fg">{children}</h3>,
          h2: ({ children }) => <h3 className="mt-4 text-[22px] font-bold leading-tight text-fg">{children}</h3>,
          h3: ({ children }) => <h4 className="mt-3 text-[18px] font-bold text-fg">{children}</h4>,
          p: ({ children }) => <p className="whitespace-pre-line">{children}</p>,
          strong: ({ children }) => <strong className="font-bold text-fg">{children}</strong>,
          a: ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer" className="break-all font-semibold text-brand-600 underline underline-offset-2">{children}</a>,
          img: () => null,
          ul: ({ children }) => <ul className="list-disc space-y-1 pl-5">{children}</ul>,
          ol: ({ children }) => <ol className="list-decimal space-y-1 pl-5">{children}</ol>,
          table: ({ children }) => (
            <div role="region" aria-label="Review notes table" tabIndex={0} className="my-3 max-w-full overflow-x-auto rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600">
              <table className="w-full min-w-[34rem] border-separate border-spacing-1 text-left tabular-nums [&_th]:bg-elevated [&_th]:px-4 [&_th]:py-3 [&_th]:text-[15px] [&_th]:font-bold [&_th]:text-fg [&_th:first-child]:w-24 [&_th:nth-child(2)]:bg-sky-700 [&_th:nth-child(2)]:text-white [&_th:nth-child(3)]:bg-teal-700 [&_th:nth-child(3)]:text-white [&_th:nth-child(4)]:bg-blue-900 [&_th:nth-child(4)]:text-white [&_td]:whitespace-nowrap [&_td]:px-4 [&_td]:py-3 [&_td]:text-right [&_td]:text-[20px] [&_td]:font-semibold [&_td]:text-fg sm:[&_td]:text-[24px] [&_td:first-child]:bg-elevated/70 [&_td:first-child]:text-left [&_td:nth-child(2)]:bg-sky-500/10 [&_td:nth-child(3)]:bg-teal-500/10 [&_td:nth-child(4)]:bg-blue-500/10">
                {children}
              </table>
            </div>
          ),
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
