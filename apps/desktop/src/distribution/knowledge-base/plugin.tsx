import { Button } from '@hermes/plugin-sdk'
import { useStore } from '@nanostores/react'
import { useEffect, useState } from 'react'

import { $apiRequestScope } from '@/api/client'
import { createPluginContext, type PluginContext } from '@/contrib/plugin'
import { hostHas } from '@/lib/host-capabilities'
import { $connection } from '@/store/session'

import { KnowledgeBaseReview } from './review'

interface Connection {
  kb?: string
  departments?: string[]
  bots?: string[]
  roots?: string[]
  personal?: string
  operators?: string
  archive?: string
  operator?: string
  assignment?: string
  it_view?: boolean
}

interface OperatorInfo {
  id: string
  departments: string[]
  bots: string[]
  deposit?: boolean
}

interface Report {
  valid: boolean
  mode?: 'it' | 'operator'
  connection: Connection
  departments: string[]
  bots: string[]
  operators?: OperatorInfo[]
  errors: string[]
  warnings: string[]
}

interface State {
  connection: Connection
  checking: boolean
  report?: Report
  error?: string
  results: {
    bot: string
    status: string
    version?: string
    error?: string
    storage_warning?: string
    warnings?: string[]
    variants?: { skill: string; base: string; pending: boolean }[]
  }[]
}

const help = 'text-sm text-muted-foreground'

const knowledgeBaseContext = createPluginContext('hermes-kb')

export function KnowledgeBasePage() {
  const connection = useStore($connection)
  const scope = useStore($apiRequestScope)

  if (!hostHas('nativeFolderPicker') || connection?.mode === 'remote') {
    return <p className={help}>Per collegare una KB, apri ReQurv One e seleziona la connessione locale.</p>
  }

  if (scope.profile && scope.profile !== 'default') {
    return <p className={help}>Seleziona il profilo principale di ReQurv One per gestire la KB.</p>
  }

  return <KnowledgeBaseSettings ctx={knowledgeBaseContext} key={JSON.stringify([scope.connectionId, scope.profile])} />
}

export function KnowledgeBaseSettings({ ctx }: { ctx: PluginContext }) {
  const [state, setState] = useState<State>()
  const [report, setReport] = useState<Report>()
  const [itSelection, setItSelection] = useState<{ path: string; operators: OperatorInfo[]; operator: string }>()
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let active = true
    void ctx
      .rest<State>('/state')
      .then(next => {
        if (!active) {
          return
        }
        setState(next)
      })
      .catch((failure: unknown) => {
        if (active) {
          setError(String(failure))
        }
      })
    return () => {
      active = false
    }
  }, [ctx, reload])

  useEffect(() => {
    if (!state?.checking) {
      return
    }
    let cancelled = false
    const timer = setTimeout(() => {
      void ctx
        .rest<State>('/state')
        .then(next => {
          if (!cancelled) {
            setState(next)
          }
        })
        .catch((failure: unknown) => {
          if (!cancelled) {
            setError(String(failure))
            setState({ ...state, checking: false })
          }
        })
    }, 750)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [ctx, state])

  const perform = async (label: string, action: () => Promise<void>) => {
    setBusy(label)
    setError('')
    try {
      await action()
    } catch (failure) {
      setError(String(failure))
    } finally {
      setBusy('')
    }
  }

  const blocked = Boolean(busy || state?.checking)
  const pick = () =>
    void perform('Verifica della cartella KB', async () => {
      const result = await ctx.files.requestFolder()
      if (!result.ok) {
        throw new Error(result.message || 'Impossibile aprire il selettore delle cartelle.')
      }
      if (!result.folder) {
        return
      }
      setReport(undefined)
      setItSelection(undefined)
      const body = { path: result.folder.path }
      const preview = await ctx.rest<Report>('/validate', { method: 'POST', body })
      if (preview.valid && preview.mode === 'it' && preview.operators?.length) {
        setItSelection({
          path: result.folder.path,
          operators: preview.operators,
          operator: preview.operators[0].id
        })
        return
      }
      if (!preview.valid) {
        setReport(preview)
        return
      }
      const saved = await ctx.rest<State>('/connect', { method: 'POST', body })
      setState(saved)
      setReport(saved.report)
    })

  const applyOperator = () => {
    if (!itSelection) {
      return
    }
    const choice = itSelection
    void perform('Applicazione vista utente', async () => {
      const body = { path: choice.path, operator: choice.operator }
      const saved = await ctx.rest<State>('/apply', { method: 'POST', body })
      setState(saved)
      setReport(saved.report)
      setItSelection(undefined)
    })
  }

  if (!state) {
    return (
      <div className="space-y-2">
        {error ? (
          <>
            <p className={help} role="alert">
              {error}
            </p>
            <Button
              onClick={() => {
                setError('')
                setReload(reload + 1)
              }}
              variant="secondary"
            >
              Riprova
            </Button>
          </>
        ) : (
          <p className={help} role="status">
            Lettura del collegamento KB…
          </p>
        )}
      </div>
    )
  }

  return (
    <div className="flex h-full w-full flex-col gap-6 overflow-y-auto p-6 sm:p-8">
      <section aria-labelledby="kb-folders" className="space-y-3">
        <div>
          <h2 className="text-base font-semibold" id="kb-folders">
            Cartelle aziendali
          </h2>
          <p className={help}>
            Seleziona la tua cartella KB. Reparti e utenza vengono rilevati automaticamente. I file devono essere
            disponibili offline.
          </p>
        </div>
        <Button disabled={blocked} onClick={pick} type="button">
          {state.connection.roots?.length ? 'Cambia cartella KB…' : 'Scegli cartella KB…'}
        </Button>
        <p className={help} role="status">
          {busy ? `${busy}…` : state.checking ? 'Allineamento dei bot in corso…' : ''}
        </p>
        {(error || state.error) && (
          <p className="break-words text-sm text-destructive" role="alert">
            {error || state.error}
          </p>
        )}
        {report && <ValidationReport report={report} />}
        {itSelection && (
          <div className="space-y-3 rounded-md border border-border p-4">
            <div>
              <h3 className="text-sm font-semibold">Vista IT rilevata</h3>
              <p className={help}>
                Seleziona l’utente e premi Applica: l’app resetta gli agenti locali e apre la vista operatore senza
                modificare la KB su cloud.
              </p>
            </div>
            <label className="flex flex-col gap-1 text-sm" htmlFor="kb-it-operator">
              Utente
            </label>
            <select
              aria-label="Utente"
              className="rounded-md border border-border bg-background px-3 py-2 text-sm"
              disabled={blocked}
              id="kb-it-operator"
              onChange={event => setItSelection({ ...itSelection, operator: event.target.value })}
              value={itSelection.operator}
            >
              {itSelection.operators.map(operator => (
                <option key={operator.id} value={operator.id}>
                  {operator.id}
                </option>
              ))}
            </select>
            <Button disabled={blocked || !itSelection.operator} onClick={applyOperator} type="button">
              Applica
            </Button>
          </div>
        )}
      </section>
      <section aria-labelledby="kb-saved" className="space-y-3 border-t border-border pt-4">
        <h2 className="text-base font-semibold" id="kb-saved">
          Collegamento salvato
        </h2>
        {state.connection.roots?.length ? (
          <>
            <ReadOnlyConnection connection={state.connection} />
            <Button
              disabled={blocked}
              onClick={() =>
                void perform('Avvio dell’allineamento', async () => {
                  setState(await ctx.rest<State>('/check', { method: 'POST' }))
                })
              }
              variant="secondary"
            >
              Controlla e allinea bot
            </Button>
            <ul aria-label="Esito allineamento" className="space-y-2 text-sm">
              {state.results.map(row => (
                <li className="break-words" key={row.bot}>
                  <strong>{row.bot}</strong> — {row.status}
                  {row.version ? ` (${row.version})` : ''}
                  {[row.error, row.storage_warning, ...(row.warnings || [])].filter(Boolean).map((issue, index) => (
                    <p className={help} key={index}>
                      {issue}
                    </p>
                  ))}
                  {row.variants?.map(variant => (
                    <p className={help} key={variant.skill}>
                      {variant.skill} · {variant.pending ? 'in attesa di revisione IT' : 'gestita'}
                    </p>
                  ))}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className={help}>
            Nessun collegamento salvato. Se la cartella non è valida, la configurazione non cambia.
          </p>
        )}
      </section>
      {(state.connection.operators ||
        (state.connection.assignment && !state.connection.it_view)) && (
        <KnowledgeBaseReview
          allowPublish={!state.connection.assignment}
          ctx={ctx}
          disabled={blocked}
          key={JSON.stringify(state.connection)}
        />
      )}
    </div>
  )
}

function ValidationReport({ report }: { report: Report }) {
  // Nothing to report once the folders check out: the person only has to know whether it is set
  // up, and a green heading is not an answer they need twice.
  if (report.valid && report.errors.length === 0 && report.warnings.length === 0) {
    return null
  }

  return (
    <section aria-label="Esito verifica" aria-live="polite" className="space-y-2 border-t border-border pt-3 text-sm">
      <h3 className={`font-semibold ${report.valid ? '' : 'text-destructive'}`}>
        {report.valid ? 'Da controllare' : 'Cartelle non valide'}
      </h3>
      {report.errors.length > 0 && (
        <ul className="space-y-1 break-words text-destructive">
          {report.errors.map(issue => (
            <li key={issue}>{issue}</li>
          ))}
        </ul>
      )}
      {report.warnings.length > 0 && (
        <ul className={`${help} space-y-1`}>
          {report.warnings.map(issue => (
            <li key={issue}>{issue}</li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** The last segment of a path: enough to recognise the folder, without printing a machine path. */
const folderName = (path: string) => path.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || path

function ReadOnlyConnection({ connection }: { connection: Connection }) {
  return (
    <dl className="space-y-2 break-words text-sm">
      <div>
        <dt className={help}>Utenza</dt>
        <dd>{connection.operator ?? 'IT'}</dd>
      </div>
      {connection.departments && (
        <div>
          <dt className={help}>Reparti rilevati</dt>
          <dd>{connection.departments.join(', ')}</dd>
        </div>
      )}
      {connection.bots && (
        <div>
          <dt className={help}>Bot pubblicati</dt>
          <dd>{connection.bots.join(', ')}</dd>
        </div>
      )}
      <div>
        <dt className={help}>Cartelle collegate</dt>
        <dd>{[connection.kb, connection.personal, connection.archive]
            .filter((path): path is string => Boolean(path))
            .map(folderName).join(', ')}</dd>
      </div>
    </dl>
  )
}
