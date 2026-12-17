const it = {
  intro: 'Collega a Hive il profilo attivo sulla connessione selezionata. Chiedi la chiave al tuo referente IT.',
  key: 'Chiave Hive',
  newKey: 'Nuova chiave Hive',
  connect: 'Collega Hive',
  replace: 'Sostituisci chiave',
  connecting: 'Connessione a Hive in corso…',
  loading: 'Controllo della connessione…',
  notConnected: 'Hive non è ancora collegato.',
  keySaved: 'Chiave salvata. Manca un modello per la chat.',
  model: 'Modello per le nuove chat',
  retryModel: 'Controlla i modelli',
  refused: 'Hive non ha accettato la chiave. Controllala o chiedine una nuova a IT.',
  offline: 'Hive non è raggiungibile. Controlla la rete e riprova.',
  noModel: 'Non ci sono modelli approvati disponibili per questa chiave. Chiedi a IT di abilitarne uno.',
  error: 'Non è stato possibile completare la configurazione. Riprova o contatta IT.',
  readError: 'Non è stato possibile controllare la connessione. Riapri Hive per riprovare.'
}

const en: typeof it = {
  intro: 'Connect the active profile on the selected connection to Hive. Ask your IT team for a key.',
  key: 'Hive key',
  newKey: 'New Hive key',
  connect: 'Connect Hive',
  replace: 'Replace key',
  connecting: 'Connecting to Hive…',
  loading: 'Checking the connection…',
  notConnected: 'Hive is not connected yet.',
  keySaved: 'Key saved. No chat model is set yet.',
  model: 'Model for new chats',
  retryModel: 'Check models',
  refused: 'Hive did not accept the key. Check it or ask IT for a new one.',
  offline: 'Hive could not be reached. Check your connection and try again.',
  noModel: 'No approved models are available for this key. Ask IT to enable one.',
  error: 'Setup could not finish. Try again or contact IT.',
  readError: 'The connection could not be checked. Reopen Hive to try again.'
}

export const hiveCopy = (locale: string) => (locale.split('-')[0] === 'it' ? it : en)
