import { HIVE_COPY } from './i18n'

/**
 * The product's own page. Two sections, because a non-technical user has exactly two decisions
 * here: the key that connects this computer, and the model it answers with.
 */
export function HivePage() {
  return (
    <div className="mx-auto flex h-full w-full max-w-3xl flex-col gap-6 overflow-y-auto p-8">
      <header className="grid gap-1">
        <h1 className="text-xl font-semibold">{HIVE_COPY.title}</h1>
        <p className="text-sm text-(--ui-text-secondary)">{HIVE_COPY.intro}</p>
      </header>
      <section className="grid gap-2">
        <h2 className="text-sm font-medium">{HIVE_COPY.keySection}</h2>
      </section>
      <section className="grid gap-2">
        <h2 className="text-sm font-medium">{HIVE_COPY.modelsSection}</h2>
      </section>
    </div>
  )
}
