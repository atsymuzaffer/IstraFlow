import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sqlServerBatch } from './mutation.ts'
import { verifyMssql, verifyReads } from './verifyMssql.ts'

test('SQL Server verification builds parameterized, temporary-table batches without live credentials', async () => {
  let count = 0
  await verifyMssql(async (sql, values) => {
    count++
    assert.ok(!sql.includes('Fixture') && !sql.includes('İzmir'))
    assert.match(sql, /CREATE TABLE #IstraFlowCheck/)
    if (count > 2) {
      if (count === 3) {
        assert.match(sql, /SELECT TOP \(10\).*FROM #IstraFlowCheck.*\[Category\] = @p0/)
        assert.ok(!sql.includes("Ağ'ın"))
        assert.deepEqual(values, ["Ağ'ın ürünleri", "İzmir'in ürünü", "Ağ'ın ürünleri"])
        return [[1, "İzmir'in ürünü", 42.5]]
      }
      assert.match(sql, /SELECT TOP \(101\) 1 FROM #IstraFlowCheck WHERE \[Id\] = @p0/)
      assert.equal(values[0], count === 4 ? '2' : '3')
      return count === 4 ? [[1]] : []
    }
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
  assert.equal(count, 5)
  await assert.rejects(verifyMssql(async () => []))
  assert.throws(() => sqlServerBatch([{ sql: '', values: Array(2001).fill(null) }]))
})

test('SQL Server pilot fails if a lookup or a missing request returns unrelated rows', async () => {
  const row = [1, "İzmir'in ürünü", 42.5]
  await assert.rejects(verifyReads(async () => [row, row]))
  await assert.rejects(verifyReads(async (sql) => (sql.includes('[Category]') ? [row] : [[1]])))
})
