// קריאת קובץ מדידה (DWG/DXF/DWF) ברקע, כדי שהמסך לא ייתקע בזמן שמדידה כבדה נקראת. נקרא מ-Plan.parseFileBg (dwgplan.js)
// אותו קוד בדיוק כמו בדף (planformats.js + dwgplan.js), רק בתוך Worker
'use strict';
self.PLAN_BASE = new URL('../', self.location.href).href;
importScripts('../vendor/jszip.min.js', 'planformats.js', 'dwgplan.js', 'plandwf.js');
self.onmessage = async e => {
  const { id, name, type, buf, page } = e.data;
  try {
    const r = await self.Plan.parseFile(new File([buf], name, { type: type || '' }), page);
    self.postMessage({ id, geom: r.geom });
  } catch (err) {
    self.postMessage({ id, error: (err && err.message) || String(err) });
  }
};
