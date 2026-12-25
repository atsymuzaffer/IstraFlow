import { createApp } from './api.ts'
import { openDatabase } from './database.ts'

process.umask(0o077)
const db = openDatabase()
const port = Number(process.env.PORT || 3100)
const host = process.env.ISTRA_CONTAINER === '1' ? '0.0.0.0' : '127.0.0.1'
createApp(db).listen(port, host, () => console.log('Team server listening on', port))
