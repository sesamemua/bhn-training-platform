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
            <div role="region" aria-label="Review notes table" tabIndex={0} className="my-2 max-w-full overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600">
              <table className="w-max min-w-[16rem] border-collapse text-[14px] tabular-nums [&_th]:border-b [&_th]:border-line [&_th]:px-3 [&_th]:py-1.5 [&_th]:text-right [&_th]:text-[12px] [&_th]:font-semibold [&_th]:text-muted [&_th:first-child]:text-left [&_td]:whitespace-nowrap [&_td]:px-3 [&_td]:py-1 [&_td]:text-right [&_td]:font-normal [&_td]:text-muted [&_td:first-child]:text-left [&_td_strong]:text-fg">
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
