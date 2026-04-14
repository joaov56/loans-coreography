type LogLevel = 'info' | 'warn' | 'error' | 'debug'

const COLORS: Record<LogLevel, string> = {
  info:  '\x1b[36m',  // cyan
  warn:  '\x1b[33m',  // yellow
  error: '\x1b[31m',  // red
  debug: '\x1b[90m',  // grey
}
const RESET = '\x1b[0m'
const BOLD  = '\x1b[1m'

function log(level: LogLevel, service: string, message: string, meta?: object) {
  const color = COLORS[level]
  const ts    = new Date().toISOString()
  const metaStr = meta ? ' ' + JSON.stringify(meta) : ''
  const line = `${color}${BOLD}[${level.toUpperCase()}]${RESET} ${BOLD}${service}${RESET} ${ts} — ${message}${metaStr}`

  if (level === 'error') {
    process.stderr.write(line + '\n')
  } else {
    process.stdout.write(line + '\n')
  }
}

export function createLogger(service: string) {
  return {
    info:  (msg: string, meta?: object) => log('info',  service, msg, meta),
    warn:  (msg: string, meta?: object) => log('warn',  service, msg, meta),
    error: (msg: string, meta?: object) => log('error', service, msg, meta),
    debug: (msg: string, meta?: object) => log('debug', service, msg, meta),
  }
}
