// Browser side, shared by the project pages: mic → WebRTC offer → our server → answer; events on 'oai-events'.
// Usage: const s = await connectLive({ body: {...}, onEvent: (e) => {} }); later s.end().
window.T = new URLSearchParams(location.search).get('t');
window.api = async (path, body) => {
  const r = await fetch(`${path}${path.includes("?") ? "&" : "?"}t=${T}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = r.status === 204 ? {} : await r.json();
  if (!r.ok) throw new Error(j.error || r.status);
  return j;
};
window.connectLive = async ({ body = {}, onEvent = () => {}, audioEl, stream }) => {
  const mic = stream || await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); // stream: a page-made track (#3 mixes)
  const pc = new RTCPeerConnection();
  const out = audioEl || Object.assign(document.body.appendChild(document.createElement('audio')), { autoplay: true, playsInline: true });
  pc.ontrack = (e) => { out.srcObject = e.streams[0]; };
  mic.getTracks().forEach((t) => pc.addTrack(t, mic));
  const dc = pc.createDataChannel('oai-events');
  dc.onmessage = (m) => onEvent(JSON.parse(m.data));
  await pc.setLocalDescription(await pc.createOffer());
  await new Promise((ok) => { if (pc.iceGatheringState === 'complete') return ok(); pc.onicegatheringstatechange = () => pc.iceGatheringState === 'complete' && ok(); setTimeout(ok, 8000); });
  const j = await api('/api/session', { ...body, sdp: pc.localDescription.sdp });
  await pc.setRemoteDescription({ type: 'answer', sdp: j.sdp });
  return {
    pc, dc, mic, id: j.session_id,
    send: (e) => dc.readyState === 'open' && dc.send(JSON.stringify(e)),
    end: async () => { try { await api('/api/end', { session_id: j.session_id }); } catch {} setTimeout(() => { pc.close(); mic.getTracks().forEach((t) => t.stop()); }, 4000); },
  };
};
