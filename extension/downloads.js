// Injectable helpers also used by the synthetic tests. No download URL is returned to MCP.
(function (root) {
  function isMixamo(url) {
    try { const u = new URL(url); return u.protocol === 'https:' && ['www.mixamo.com', 'mixamo.com'].includes(u.hostname); } catch { return false; }
  }
  function sameOptions(a, b) {
    return ['format', 'skin', 'fps', 'keyframe_reduction'].every(key => a[key] === b[key]);
  }
  function matches(job, item) {
    return job.download_id === null && ['submitting', 'awaiting_download', 'unconfirmed'].includes(job.state) &&
      Date.parse(item.startTime) >= job.started_at && Date.parse(item.startTime) <= job.started_at + 180000 &&
      isMixamo(item.referrer) && /\.(fbx|dae|zip)$/i.test(item.filename || '');
  }
  function receipt(job, item) {
    return { ...job, download_id: item.id, state: item.state === 'complete' ? 'complete' : item.state === 'interrupted' ? 'interrupted' : 'downloading',
      filename: item.filename, bytes_received: item.bytesReceived, total_bytes: item.totalBytes, exists: item.exists, error: item.error || null };
  }
  root.MixamoDownloads = { isMixamo, sameOptions, matches, receipt };
})(globalThis);
