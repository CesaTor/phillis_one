import { Button } from '@hermes/plugin-sdk'
import { useState } from 'react'

import type { PluginContext } from '@/contrib/plugin'

interface ProposalRef {
  operator: string
  bot: string
  skill: string
  rev: string
}

interface Proposal extends Omit<ProposalRef, 'rev'> {
  revision: string
  parallel: boolean
}

interface Review {
  base: string
  version: string
  digest: string
  official_digest: string
  files: { file: string; diff: string; truncated: boolean }[]
}

export function KnowledgeBaseReview({
  allowPublish = true,
  ctx,
  disabled
}: {
  allowPublish?: boolean
  ctx: PluginContext
  disabled: boolean
}) {
  const [items, setItems] = useState<{ proposals: Proposal[]; warnings: string[] }>()
  const [review, setReview] = useState<{ ref: ProposalRef; result: Review }>()
  const [decision, setDecision] = useState<'archive' | 'publish'>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const post = <T,>(path: string, body: unknown) => ctx.rest<T>(path, { method: 'POST', body })
  const perform = async (action: () => Promise<void>) => {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (failure) {
      setError(String(failure))
    } finally {
      setBusy(false)
    }
  }
  const load = async () => {
    setReview(undefined)
    setDecision(undefined)
    setItems(await ctx.rest<NonNullable<typeof items>>('/proposals'))
  }

  return (
    <section aria-labelledby="kb-review" className="space-y-3 border-t border-border pt-4">
      <h2 className="text-base font-semibold" id="kb-review">
        Revisione IT
      </h2>
      <fieldset className="min-w-0 space-y-3" disabled={disabled || busy}>
        <Button onClick={() => void perform(load)} type="button" variant="secondary">
          Leggi proposte IT
        </Button>
        {items && (
          <>
            {items.warnings.map(message => (
              <p className="break-words text-sm text-muted-foreground" key={message}>
                {message}
              </p>
            ))}
            {items.proposals.length ? (
              <ul className="space-y-1">
                {items.proposals.map(({ revision, parallel, ...proposal }) => (
                  <li key={`${proposal.operator}/${proposal.bot}/${revision}`}>
                    <Button
                      className="h-auto whitespace-normal text-left"
                      onClick={() =>
                        void perform(async () => {
                          setDecision(undefined)
                          setNotice('')
                          setReview(undefined)
                          const ref = { ...proposal, rev: revision }
                          setReview({ ref, result: await post<Review>('/review', ref) })
                        })
                      }
                      type="button"
                      variant="ghost"
                    >
                      {proposal.skill} · {proposal.bot} · {proposal.operator}
                      {parallel ? ' (variante parallela)' : ''}
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">Non ci sono nuove proposte.</p>
            )}
          </>
        )}
        {review && (
          <div className="space-y-3 text-sm">
            <h3 className="font-semibold">
              {review.ref.skill} · {review.ref.bot} · {review.ref.operator}
            </h3>
            <p className="text-muted-foreground">
              Base {review.result.base} · versione ufficiale {review.result.version}
            </p>
            {review.result.files.map(file => (
              <details key={file.file} open={review.result.files.length === 1}>
                <summary className="cursor-pointer break-words">
                  {file.file}
                  {file.truncated ? ' (anteprima)' : ''}
                </summary>
                <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words p-2 text-xs">{file.diff}</pre>
              </details>
            ))}
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => setDecision('archive')} type="button" variant="secondary">
                Archivia senza pubblicare
              </Button>
              {allowPublish && (
                <Button
                  disabled={!review.result.files.length}
                  onClick={() => setDecision('publish')}
                  type="button"
                  variant="secondary"
                >
                  Pubblica e archivia
                </Button>
              )}
            </div>
            {!allowPublish && (
              <p className="text-sm text-muted-foreground">
                Nella KB la pubblicazione avviene aggiornando la biblioteca IT: puoi solo archiviare la proposta.
              </p>
            )}
            {decision && (
              <>
                <p>
                  {decision === 'publish'
                    ? 'Verifica le modifiche prima di pubblicarle: i colleghi riceveranno la nuova versione.'
                    : 'La proposta resta nello storico. La versione ufficiale non cambia.'}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => setDecision(undefined)} type="button" variant="secondary">
                    Annulla
                  </Button>
                  <Button
                    onClick={() =>
                      void perform(async () => {
                        const { version, digest, official_digest } = review.result
                        const result = await post<{ warnings?: string[] }>('/close', {
                          ...review.ref,
                          expected_version: version,
                          digest,
                          official_digest,
                          publish_change: decision === 'publish'
                        })
                        setNotice(['Decisione salvata.', ...(result.warnings ?? [])].join(' '))
                        await load()
                      })
                    }
                    type="button"
                  >
                    Conferma
                  </Button>
                </div>
              </>
            )}
          </div>
        )}
      </fieldset>
      <p className="break-words text-sm text-muted-foreground" role="status">
        {busy ? 'Operazione in corso…' : notice}
      </p>
      {error && (
        <p className="break-words text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}
