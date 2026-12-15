const note = await ensureNote('시험/강의안 A.md', '본문\n');
const { view } = await openNote(note);
const shot = await makePng('#3366cc', 'shot');
const prevented = paste(view, [shot]);
const markerSeen = view.editor.getValue().includes('a4pimg://');
await waitFor(() => noMarkers(view));
await sleep(500);
return JSON.stringify({ prevented, markerSeen, text: view.editor.getValue(), files: filesIn('_첨부'), puts: ST.puts.map((p) => ({ key: p.key, inm: p.inm, type: p.type })) }, null, 1);
