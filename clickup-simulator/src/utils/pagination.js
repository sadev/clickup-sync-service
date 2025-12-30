// Pagination utilities
export function encodeCursor(value) {
  return Buffer.from(JSON.stringify(value)).toString('base64');
}

export function decodeCursor(cursor) {
  try {
    return JSON.parse(Buffer.from(cursor, 'base64').toString('utf8'));
  } catch (e) {
    return null;
  }
}

export function paginateResults(items, cursor, limit = 100) {
  let startIndex = 0;

  // Decode cursor to get the last seen item identifier
  if (cursor) {
    const cursorData = decodeCursor(cursor);
    if (cursorData && cursorData.lastUpdatedAt) {
      // Find the index of the item after the cursor
      startIndex = items.findIndex(item => 
        new Date(item.updated_at).getTime() > new Date(cursorData.lastUpdatedAt).getTime() ||
        (new Date(item.updated_at).getTime() === new Date(cursorData.lastUpdatedAt).getTime() && 
         item.task_id > cursorData.lastTaskId)
      );
      if (startIndex === -1) {
        // No more items
        return {
          items: [],
          next_cursor: null,
          has_more: false
        };
      }
    }
  }

  // Get the page of results
  const pageItems = items.slice(startIndex, startIndex + limit);
  const hasMore = startIndex + limit < items.length;

  // Generate next cursor if there are more items
  let nextCursor = null;
  if (hasMore && pageItems.length > 0) {
    const lastItem = pageItems[pageItems.length - 1];
    nextCursor = encodeCursor({
      lastUpdatedAt: lastItem.updated_at,
      lastTaskId: lastItem.task_id
    });
  }

  return {
    items: pageItems,
    next_cursor: nextCursor,
    has_more: hasMore
  };
}
