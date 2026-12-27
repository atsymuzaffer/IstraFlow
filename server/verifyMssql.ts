import assert from 'node:assert/strict'
import { parseMutation } from '../src/domain/mutation.ts'
import type { FormValues } from '../src/domain/types.ts'
import { buildQuery, connections, resolve, sqlServer } from './lookup.ts'
import { compileWrite, presenceQuery, sqlServerBatch } from './mutation.ts'

const fixture =
  'CREATE TABLE #IstraFlowCheck (Id INT PRIMARY KEY, Label NVARCHAR(80), Amount DECIMAL(12,2));'
const insert = 'INSERT INTO Fixture (Id,Label,Amount) VALUES (@id,@label,@amount)'
const update = 'UPDATE Fixture SET Amount=@amount WHERE Id=@id'
const remove = 'DELETE FROM Fixture WHERE Id=@id'
const first = { id: 1, label: "İzmir'in ürünü", amount: '10.01' }

// Only these fixed commands run, on a session-scoped temporary table. Named
// connection entries provide TLS/login settings, never statement targets.
function batch(rows: [string, FormValues][]) {
  let offset = 0
  const commands = rows.map(([statement, values]) => {
    const compiled = compileWrite(
      parseMutation(statement),
      ['Id', 'Label', 'Amount'],
      values,
      'dbo',
      offset,
    )
    offset += compiled.values.length
    const sql = compiled.sql.replace('[dbo].[Fixture]', '#IstraFlowCheck')
    assert.ok(sql.includes('#IstraFlowCheck') && !sql.includes('[dbo]'))
    return { ...compiled, sql }
  })
  return sqlServerBatch(commands)
}

type Execute = (sql: string, values: (string | null)[]) => Promise<unknown[][]>
export async function verifyMssql(execute: Execute) {
  const successful = batch([
    [insert, first],
    [insert, { ...first, id: 2 }],
    [update, { id: 1, amount: '22.45' }],
    [remove, { id: 2 }],
  ])
  const rows = await execute(
    fixture +
      '\n' +
      successful.sql +
      ';\nSELECT Id,Label,CONVERT(VARCHAR(30),Amount) FROM #IstraFlowCheck;',
    successful.values,
  )
  assert.deepEqual(rows, [[1, first.label, '22.45']])
  const failed = batch([
    [insert, first],
    [remove, { id: 99 }],
  ])
  const sql =
    fixture +
    `
    DECLARE @expected INT=0;
    BEGIN TRY
      ${failed.sql}
    END TRY
    BEGIN CATCH
      IF ERROR_NUMBER()<>50001 THROW;
      SET @expected=1;
    END CATCH;
    SELECT @expected,COUNT(*) FROM #IstraFlowCheck;`
  assert.deepEqual(await execute(sql, failed.values), [[1, 0]])
  await verifyReads(execute)
}

export async function verifyReads(execute: Execute) {
  const group = "Ağ'ın ürünleri"
  const lookup = buildQuery(
    {
      name: 'Pilot',
      connection: 'Pilot',
      table: 'Fixture',
      valueColumn: 'Id',
      labelColumn: 'Label',
      extra: ['Amount'],
      limit: 10,
      descending: false,
      filters: [{ column: 'Category', operator: 'eq', value: group }],
    },
    ['Id', 'Label', 'Amount', 'Category'].map((name) => ({ name, type: 'nvarchar' })),
    { id: 'pilot', name: 'Pilot', role: 'Requester' },
    'dbo',
  )
  const ddl = `CREATE TABLE #IstraFlowCheck (Id INT PRIMARY KEY, Label NVARCHAR(80), Amount DECIMAL(12,2), Category NVARCHAR(80));
    INSERT INTO #IstraFlowCheck VALUES (1,@p1,42.50,@p2),(2,N'Other',0,N'Other');`
  const query = lookup.sql.replace('[dbo].[Fixture]', '#IstraFlowCheck')
  assert.ok(query.includes('FROM #IstraFlowCheck') && !query.includes('[dbo]'))
  assert.deepEqual(await execute(ddl + query, [...lookup.values, first.label, group]), [
    [1, first.label, 42.5],
  ])

  const parsed = parseMutation('INSERT INTO Fixture (Id,Label) VALUES (@_requestId,@label)')
  const presence = presenceQuery(parsed, 'dbo').replace('[dbo].[Fixture]', '#IstraFlowCheck')
  assert.ok(presence.includes('FROM #IstraFlowCheck') && !presence.includes('[dbo]'))
  const check = fixture + ' INSERT INTO #IstraFlowCheck VALUES (1,@p1,10.00),(2,@p1,20.00); ' + presence
  assert.deepEqual(await execute(check, ['2', first.label]), [[1]])
  assert.deepEqual(await execute(check, ['3', first.label]), [])
}

if (import.meta.main) {
  const alias = process.argv[2]
  if (!alias) {
    console.error('Usage: npm run verify:mssql -- <dedicated-test-alias>')
    process.exitCode = 1
  } else {
    try {
      const target = connections().find((c) => c.id === alias && c.driver === 'mssql')
      if (!target) throw new Error('Test alias missing')
      const source = resolve(target.id, target.tables[0])
      if (source.driver !== 'mssql') throw new Error('SQL Server required')
      await verifyMssql((sql, values) => sqlServer(source, sql, values, true))
      console.log(
        'SQL Server temporary-table checks passed: Unicode, decimal, insert, update, delete, rollback, filtered lookup and request presence.',
      )
    } catch {
      console.error(
        'SQL Server test failed. Check the test alias, TLS certificate, credentials and temporary table support.',
      )
      process.exitCode = 1
    }
  }
}
