// Every page of a paged list, in page order. Page 1 is read first because it tells how many
// pages there are; the rest are then read a few at a time instead of one after another (one
// round trip per page made long exports and "load everything" reports slow).
//   readPage(page) → the page's result
//   pageCountOf(result) → the number of pages, or null when the result does not say
//     (then pages are read one after another until hasMoreAfter(result) is false)
//   itemsOf(result) → the page's rows
//   maxPages: more pages than this throws tooLarge() before anything else is read
//   concurrency: how many pages are read at the same time
export async function readAllPages(
  readPage,
  {
    pageCountOf = (result) => result?.pagination?.totalPages ?? null,
    hasMoreAfter = (result) => result?.pagination?.hasNextPage === true,
    itemsOf = (result) => result.items,
    maxPages = Infinity,
    tooLarge = () => new Error('Too many pages to read at once.'),
    concurrency = 4,
  } = {},
) {
  const first = await readPage(1)
  const pageCount = pageCountOf(first)

  if (!Number.isInteger(pageCount)) {
    const results = [first]
    for (let page = 2; hasMoreAfter(results[results.length - 1]); page += 1) {
      if (page > maxPages) throw tooLarge()
      results.push(await readPage(page))
    }
    return results.flatMap(itemsOf)
  }

  if (pageCount > maxPages) throw tooLarge()
  const results = [first]
  let next = 2
  const worker = async () => {
    while (next <= pageCount) {
      const page = next
      next += 1
      results[page - 1] = await readPage(page)
    }
  }
  await Promise.all(
    Array.from({ length: Math.max(0, Math.min(concurrency, pageCount - 1)) }, worker),
  )
  return results.flatMap(itemsOf)
}
