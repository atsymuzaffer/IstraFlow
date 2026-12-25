import { createApp } from './api.ts'
import { openDatabase } from './database.ts'

process.umask(0o077)
const db = openDatabase()
const port = Number(process.env.PORT || 3100)
createApp(db).listen(port, '127.0.0.1', () => console.log('Team server listening on', port))
