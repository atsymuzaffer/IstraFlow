import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sqlServerBatch } from './mutation.ts'
import { verifyMssql } from './verifyMssql.ts'

test('SQL Server verification builds two parameterized, temporary-table batches without live credentials', async () => {
  let count = 0
  await verifyMssql(async (sql, values) => {
    count++
    assert.ok(!sql.includes('Fixture') && !sql.includes('İzmir'))
    assert.match(sql, /CREATE TABLE #IstraFlowCheck/)
    assert.match(sql, /BEGIN TRANSACTION;[\s\S]*COMMIT TRANSACTION;[\s\S]*ROLLBACK TRANSACTION;/)
    const statements = sql.match(/(INSERT INTO|UPDATE|DELETE FROM) #IstraFlowCheck/g) ?? []
    assert.equal(statements.length, count === 1 ? 4 : 2)
    assert.equal(sql.match(/@@ROWCOUNT/g)?.length, statements.length)
    assert.deepEqual(
      sql.match(/@p\d+/g),
      values.map((_, i) => '@p' + i),
    )
    if (count === 1) {
      assert.deepEqual(values, [
        '1',
        "İzmir'in ürünü",
        '10.01',
        '2',
        "İzmir'in ürünü",
        '10.01',
        '22.45',
        '1',
        '2',
      ])
      return [[1, "İzmir'in ürünü", '22.45']]
    }
    assert.match(sql, /ERROR_NUMBER\(\)<>50001/)
    return [[1, 0]]
  })
  assert.equal(count, 2)
  await assert.rejects(verifyMssql(async () => []))
  assert.throws(() => sqlServerBatch([{ sql: '', values: Array(2001).fill(null) }]))
})
