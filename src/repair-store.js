// Only Foxtrot can write, and only on explicit Save. Never replace a newer edit.
function repairStore(db) {
  const collection = db.collection('foxtrotRepairs');
  const size = 50;
  return {
    async list(cursor) {
      let query = collection.orderBy('updatedAt','desc').limit(size);
      if (cursor) query = query.startAfter(cursor);
      const {docs} = await query.get({source:'server'});
      const rows = [];
      for (const doc of docs) {
        const {revision,updatedAt,...record} = doc.data();
        if (!Number.isSafeInteger(revision) || revision<1) continue;
        try { rows.push({id:doc.id,revision,record:readRepair(record)}); }
        catch { /* Keep other repairs accessible if one record has a different format. */ }
      }
      return {rows,skipped:docs.length-rows.length,cursor:docs.length===size ? docs.at(-1) : null};
    },
    async save(record,previous) {
      const ref = previous ? collection.doc(previous.id) : collection.doc();
      const revision = (previous?.revision || 0)+1;
      await db.runTransaction(async tx=>{
        const saved = await tx.get(ref);
        if (previous ? (!saved.exists || saved.data().revision!==previous.revision) : saved.exists)
          throw Object.assign(new Error('Repair changed'),{code:'repair-conflict'});
        tx.set(ref,{...record,revision,updatedAt:firebase.firestore.FieldValue.serverTimestamp()});
      });
      return {id:ref.id,revision,record};
    }
  };
}
