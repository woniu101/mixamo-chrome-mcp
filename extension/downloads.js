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
      filename: item.filename, bytes_received: item.bytesReceived, total_bytes: item.totalBytes, exists: item.exists, danger: item.danger || null, error: item.error || null };
  }
  function exportTarget(value) {
    try {
      const url = new URL(value);
      if (url.protocol !== 'https:' || url.hostname !== 'mixamo-storage-prod.s3.us-west-2.amazonaws.com' || url.port || url.username || url.password) return null;
      if (!/^\/system\/tmp\/export_[a-f0-9-]{36}\.(fbx|dae|zip)$/i.test(url.pathname)) return null;
      if (!url.searchParams.has('X-Amz-Signature') || !url.searchParams.has('X-Amz-Expires')) return null;
      const disposition = url.searchParams.get('response-content-disposition') || '';
      const match = disposition.match(/^attachment;\s*filename="([^"\r\n]+)"$/i);
      if (!match || !/\.(fbx|dae|zip)$/i.test(match[1])) return null;
      const filename = match[1].replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/g,'').slice(0,180);
      if (!filename || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(filename)) return null;
      return { filename, extension: url.pathname.split('.').pop().toLowerCase() };
    } catch { return null; }
  }
  root.MixamoDownloads = { isMixamo, sameOptions, matches, receipt, exportTarget };
})(globalThis);
