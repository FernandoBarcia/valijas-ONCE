(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Correos = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const VERSION = '1.6.1';
  const DEFAULTS = Object.freeze({estructura:'2018v002', producto:'S0235',
    modalidad:'ST', pais:'ES', peso:'1000', largo:'20', alto:'15', ancho:'20',
    prefijo:'VALIJA', normalizarEnie:true, codificacion:'windows-1252'});
  // Posiciones humanas (1..186), contrastadas con PlantillaFicheroFormatoUnico.xls.
  const F = Object.freeze({posicion:1, estructura:2, producto:3, etiquetador:5,
    totalBultos:14, numeroBulto:15, nombre:19, apellido1:20, apellido2:21,
    empresa:23, tipoVia:25, via:26, complemento:27, numero:28, localidad:34,
    provincia:35, cp:36, pais:38, oficinaElegida:39, telefono:42, email:43, referencia:46,
    modalidad:49, peso:50, largo:51, alto:52, ancho:53, sms:79, tipoEnvio:111, fin:186});
  // Canarias (35, 38), Ceuta (51) y Melilla (52): fuera del territorio aduanero de la UE.
  // Las valijas se declaran como Documentos: campo 111 = 1, sin más datos de aduana (comprobado con un envío real de Correos).
  const ADUANA = /^(35|38|51|52)/;
  const DOCUMENTOS = '1';
  const CENTER_FIELDS = Object.freeze({codigo:['Código interno',40],nombreCentro:['Nombre de la entidad',150],
    nombre:['Nombre',300],apellido1:['Primer apellido',50],apellido2:['Segundo apellido',50],
    tipoVia:['Tipo de vía',3],via:['Vía',100],numero:['Número',5],complemento:['Complemento',100],
    cp:['Código postal',5],localidad:['Localidad',100],provincia:['Provincia',40],
    email:['Correo electrónico',50],telefono:['Teléfono',15],oficinaElegida:['Código de oficina (Codired)',7],sms:['Móvil del destinatario para SMS',9]});
  // Tipos de dirección admitidos por Correos (plantilla de importación, campo 25).
  const TIPOS_VIA = Object.freeze({C:'Calle',AV:'Avenida',PLA:'Plaza',VIA:'Vía',ALA:'Alameda',AUP:'Autopista',
    AUV:'Autovía',BUL:'Bulevar',CAM:'Camino',CAR:'Carretera',GLO:'Glorieta',PAS:'Paseo',PAJ:'Pasaje',
    RON:'Ronda',SEC:'Sector',TRA:'Travesía',OTR:'Otros'});
  const REQUIRED = Object.freeze(['codigo','nombreCentro','nombre','apellido1','apellido2','tipoVia','via','numero','cp','localidad','provincia']);
  const ADDRESS_TYPES = Object.freeze({centro:'Centro',banco:'Banco',correos:'Oficina de Correos'});
  const addressType = c => c.tipoDireccion === undefined ? 'centro' : c.tipoDireccion;
  const requiredFields = c => addressType(c)==='correos' ? [...REQUIRED,'oficinaElegida','sms'] : [...REQUIRED];
  const deliveryMode = c => addressType(c)==='correos' ? 'LS' : 'ST';
  // Banco/oficina es el lugar de recogida; el vendedor sigue siendo el destinatario.
  const exportStreet = c => addressType(c)==='centro' ? c.via : `${c.nombreCentro} · ${c.via}`;
  function checkOffice(code,sms,required) {
    text(code,'Código de oficina (Codired)',7,required);
    text(sms,'Móvil del destinatario para SMS',9,required);
    if(code && !/^\d{7}$/.test(code)) fail('Código de oficina (Codired): debe contener siete dígitos.');
    if(sms && !/^[67]\d{8}$/.test(sms)) fail('Móvil del destinatario para SMS: nueve dígitos, empezando por 6 o 7.');
  }
  const CTRL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/u;
  function fail(message) { throw new Error(message); }
  function text(value, label, max, required=false) {
    if (typeof value !== 'string') fail(`${label}: debe ser texto.`);
    if (CTRL.test(value)) fail(`${label}: contiene un tabulador, salto de línea o carácter de control.`);
    if (value !== value.trim()) fail(`${label}: elimina los espacios del principio o del final.`);
    if (required && !value) fail(`${label}: falta un dato obligatorio.`);
    if ([...value].length > max) fail(`${label}: máximo ${max} caracteres.`);
    return value;
  }
  const RECIPIENT_TEXT = new Set(['nombreCentro','nombre','apellido1','apellido2','via','numero','complemento','localidad','provincia']);
  // Signos indicados por el importador para Empresa, más el guion de complemento observado en envíos aceptados.
  const RECIPIENT_SIGNS = new Set(" .·-()'!¡¿?~,:;&/@_ª$€º+*=");
  function checkRecipientCharacters(key,value,label) {
    if (!RECIPIENT_TEXT.has(key)) return;
    const invalid=[...new Set([...value].filter(ch=>
      !/^[\p{L}0-9]$/u.test(ch) && !RECIPIENT_SIGNS.has(ch) && !(key==='complemento' && ch==='–')
    ))];
    if (invalid.length) {
      const chars=invalid.map(ch=>`«${ch}» (U+${ch.codePointAt(0).toString(16).toUpperCase().padStart(4,'0')})`).join(', ');
      fail(`${label}: caracteres no admitidos por Correos: ${chars}.${invalid.includes('´')?" Si querías escribir un apóstrofo, usa el recto (').":''}`);
    }
  }
  function centerErrors(c, forShipment=true, allowLegacyCharacters=false) {
    const errors=[];
    if (!c || typeof c !== 'object' || Array.isArray(c)) return ['Dirección no válida.'];
    if (!Object.hasOwn(ADDRESS_TYPES,addressType(c))) errors.push('Elige un tipo de dirección: centro, banco u oficina de Correos.');
    for (const [key,[label,max]] of Object.entries(CENTER_FIELDS)) {
      try {
        text(c[key] ?? (['oficinaElegida','sms'].includes(key)?'':undefined),label,max,forShipment ? requiredFields(c).includes(key) : ['codigo','nombreCentro'].includes(key));
        if (!allowLegacyCharacters) checkRecipientCharacters(key,c[key],label);
      }
      catch(e) { errors.push(e.message); }
    }
    if (typeof c.activo!=='boolean' || typeof c.validado!=='boolean') errors.push('Activo y validado deben ser valores booleanos.');
    if (c.cp && !/^\d{5}$/.test(c.cp)) errors.push('Código postal: debe contener cinco dígitos.');
    if (c.cp && /^\d{5}$/.test(c.cp) && (+c.cp.slice(0,2)<1 || +c.cp.slice(0,2)>52)) errors.push('Código postal: provincia no válida.');
    if (c.telefono && !/^\d{1,15}$/.test(c.telefono)) errors.push('Teléfono: utiliza solo dígitos, sin espacios.');
    if (c.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(c.email)) errors.push('Correo electrónico: formato no válido.');
    if (typeof c.email==='string') {
      try { emailForExport(c.email); } catch(e) { errors.push(e.message); }
    }
    if(addressType(c)==='correos') {
      try { checkOffice(c.oficinaElegida??'',c.sms??'',forShipment); } catch(e) { errors.push(e.message); }
    }
    if (forShipment) {
      if(addressType(c)!=='centro') {
        try { text(exportStreet(c),'Nombre del punto de recogida y vía juntos',100,true); } catch(e) { errors.push(e.message); }
        if(ADUANA.test(c.cp)) errors.push('Productos de juego a Canarias, Ceuta o Melilla: la declaración aduanera de mercancías aún no está implementada.');
      }
      if (c.activo!==true) errors.push('Dirección inactiva.');
      if (c.validado!==true) errors.push('Destinatario pendiente de validar.');
      if (c.tipoVia && !Object.hasOwn(TIPOS_VIA,c.tipoVia)) errors.push(`Tipo de vía no admitido por Correos: ${c.tipoVia}. Elige uno de la lista.`);
    }
    return errors;
  }
  // Código interno automático: CENTRO-001, CENTRO-002… Nunca reutiliza uno por debajo del mayor existente.
  const CODE_PREFIX='CENTRO-';
  function nextCode(centros, taken=new Set()) {
    let max=0;
    for (const c of [...(centros||[]).map(c=>c?.codigo),...taken]) {
      const m=typeof c==='string' && c.match(/^CENTRO-(\d{1,6})$/);
      if (m) max=Math.max(max,Number(m[1]));
    }
    return CODE_PREFIX+String(max+1).padStart(3,'0');
  }
  function validateCenters(list, {existing=[],allowLegacyCharacters=false}={}) {
    if (!Array.isArray(list) || !list.length || list.length>500) fail('El archivo debe contener entre 1 y 500 direcciones.');
    const ids=new Set(), assigned=new Set(existing.map(c=>c.codigo));
    return list.map((input,i)=>{
      const c={};
      for (const key of Object.keys(CENTER_FIELDS)) c[key]=input?.[key] ?? '';
      // Centros importados sin código: se les asigna uno automáticamente.
      if (c.codigo==='') { c.codigo=nextCode(list,assigned); assigned.add(c.codigo); }
      c.tipoDireccion=input?.tipoDireccion===undefined?'centro':input.tipoDireccion;
      c.activo=input?.activo; c.validado=input?.validado; c.favorito=input?.favorito===true;
      const errors=centerErrors(c,false,allowLegacyCharacters);
      if (errors.length) fail(`Dirección ${i+1}: ${errors.join(' ')}`);
      if (ids.has(c.codigo)) fail(`Código de dirección duplicado: ${c.codigo}.`);
      ids.add(c.codigo);
      return c;
    });
  }
  function planCenterImport(current, input) {
    const imported=validateCenters(input,{existing:current});
    const byCode=new Map(current.map(center=>[center.codigo,center]));
    const changes=[];
    for(const center of imported) {
      const previous=byCode.get(center.codigo);
      if(!previous || Object.keys(center).some(key=>center[key]!==previous[key])) {
        byCode.set(center.codigo,center);
        changes.push({center,previous});
      }
    }
    return {imported,changes,merged:[...byCode.values()]};
  }
  function validateConfig(c, forRecord=false) {
    if (!c || typeof c !== 'object') fail('Configuración no válida.');
    if (c.estructura!=='2018v002') fail('Solo está implementada la estructura 2018v002.');
    const products=forRecord && c.modalidad==='LS'?['S0236','S0133']:['S0235','S0132'];
    if (!products.includes(c.producto)) fail('Producto no compatible con la modalidad de entrega.');
    if (c.pais!=='ES' || !(forRecord?['ST','LS']:['ST']).includes(c.modalidad)) fail('Esta versión admite España y entrega a domicilio (ES / ST).');
    for (const k of ['peso','largo','alto','ancho']) {
      if (typeof c[k]!=='string' || !/^[1-9]\d*$/.test(c[k]) || c[k].length>(k==='peso'?5:3)) fail(`${k}: introduce un entero positivo de hasta ${k==='peso'?5:3} dígitos.`);
    }
    if (typeof c.prefijo!=='string' || !/^[A-Z0-9-]{1,20}$/.test(c.prefijo)) fail('Prefijo: de 1 a 20 letras mayúsculas, números o guiones.');
    if (typeof c.normalizarEnie!=='boolean') fail('Normalización de Ñ no válida.');
    if (!['windows-1252','utf-8','utf-8-bom'].includes(c.codificacion)) fail('Codificación no soportada.');
    return c;
  }
  function dateKey(date=new Date()) {
    const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
    const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));
    return p.year+p.month+p.day;
  }
  function checkDate(s) {
    if (!/^\d{8}$/.test(s)) fail('Fecha de envío no válida.');
    const d=new Date(`${s.slice(0,4)}-${s.slice(4,6)}-${s.slice(6,8)}T12:00:00Z`);
    if (Number.isNaN(d.getTime()) || dateKey(d)!==s) fail('Fecha de envío no válida.');
  }
  function normalizeName(value, enabled) { return enabled ? value.replace(/Ñ/g,'N').replace(/ñ/g,'n') : value; }
  // No corregir direcciones arbitrarias ni omitirlas silenciosamente.
  // El usuario confirmó la corrección concreta de la agenda original.
  function emailForExport(value) {
    if (!value) return '';
    if (/[^\x00-\x7f]/.test(value)) fail('Correo electrónico: contiene tildes o caracteres no ASCII. Corrige la dirección antes de exportar.');
    const parts=value.split('@'), local=parts[0], domain=parts[1];
    if(parts.length!==2 || !/^[A-Za-z0-9.!#$%&'*+\/=?^_`{|}~-]+$/.test(local) || local.startsWith('.') || local.endsWith('.') || local.includes('..') || !domain.includes('.') || domain.split('.').some(label=>! /^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/.test(label))) fail('Correo electrónico: formato no compatible con la exportación de Correos.');
    return value;
  }
  function position(i,n) { return n===1?'U':i===0?'C':i===n-1?'F':'R'; }
  const CP1252 = new Map([... '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ'].map((ch,i)=>[ch,[128,130,131,132,133,134,135,136,137,138,139,140,142,145,146,147,148,149,150,151,152,153,154,155,156,158,159][i]]));
  function encode(s,encoding) {
    if (encoding==='utf-8' || encoding==='utf-8-bom') {
      return new TextEncoder().encode((encoding==='utf-8-bom'?'\ufeff':'')+s);
    }
    if (encoding!=='windows-1252') fail('Codificación no soportada.');
    const bytes=[];
    for (const ch of s) {
      const n=ch.codePointAt(0);
      if (n<128 || (n>=160 && n<=255)) bytes.push(n);
      else if (CP1252.has(ch)) bytes.push(CP1252.get(ch));
      else fail(`El carácter «${ch}» no se puede representar en Windows-1252. Corrige el dato o selecciona UTF-8.`);
    }
    return new Uint8Array(bytes);
  }
  function validateRecords(records) {
    if (!Array.isArray(records) || !records.length || records.length>150) fail('El envío debe contener entre 1 y 150 paquetes.');
    const refs=new Set();
    records.forEach((row,i)=>{
      if (!Array.isArray(row) || row.length!==186) fail(`Registro ${i+1}: se esperaban 186 campos.`);
      for (let k=0;k<186;k++) if (typeof row[k]!=='string' || CTRL.test(row[k])) fail(`Registro ${i+1}, campo ${k+1}: texto no válido.`);
      if (row[0]!==position(i,records.length)) fail(`Registro ${i+1}: posición C/R/F/U incorrecta.`);
      if (row[185]!=='E') fail(`Registro ${i+1}: falta el fin de registro E.`);
      if (row[F.etiquetador-1]!=='') fail(`Registro ${i+1}: el código etiquetador debe estar vacío.`);
      if (row[1]!=='2018v002') fail(`Registro ${i+1}: estructura no soportada.`);
      for (const k of ['nombre','apellido1','apellido2','tipoVia','via','numero','cp','localidad','provincia','referencia']) {
        if (!row[F[k]-1].trim()) fail(`Registro ${i+1}: falta ${k}.`);
      }
      for (const [key,[label,max]] of Object.entries(CENTER_FIELDS)) {
        const field=key==='nombreCentro'?F.empresa:F[key];
        if (!field) continue;
        const fieldLabel=`Registro ${i+1}, ${label}`;
        text(row[field-1],fieldLabel,max);
        checkRecipientCharacters(key,row[field-1],fieldLabel);
      }
      text(row[45],`Registro ${i+1}, referencia`,100,true);
      if (!/^\d{5}$/.test(row[35])) fail(`Registro ${i+1}: código postal no válido.`);
      if (emailForExport(row[42])!==row[42]) fail(`Registro ${i+1}: el email de Correos no puede contener caracteres no ASCII.`);
      if (row[F.tipoEnvio-1]!==(ADUANA.test(row[35])?DOCUMENTOS:'')) fail(`Registro ${i+1}: tipo de envío de aduana incorrecto.`);
      if(row[F.modalidad-1]==='LS') checkOffice(row[F.oficinaElegida-1],row[F.sms-1],true);
      else if(row[F.oficinaElegida-1] || row[F.sms-1]) fail(`Registro ${i+1}: datos de oficina en una entrega a domicilio.`);
      if (row[13]!=='01' || row[14]!=='01') fail(`Registro ${i+1}: cada bulto debe ser una expedición independiente.`);
      if (refs.has(row[45])) fail('Las referencias de envío se repiten.');
      refs.add(row[45]);
      validateConfig({...DEFAULTS,estructura:row[1],producto:row[2],pais:row[37],modalidad:row[48],peso:row[49],largo:row[50],alto:row[51],ancho:row[52]},true);
    });
    return true;
  }
  function validateTXT(txt) {
    if (typeof txt!=='string' || !txt.endsWith('\r\n')) fail('El TXT debe terminar en CRLF.');
    const lines=txt.slice(0,-2).split('\r\n');
    for (const [i,line] of lines.entries()) {
      if ((line.match(/\t/g)||[]).length!==185) fail(`Línea ${i+1}: debe tener 185 tabuladores.`);
      if (!line.endsWith('\tE')) fail(`Línea ${i+1}: debe terminar en el campo E.`);
    }
    validateRecords(lines.map(line=>line.split('\t')));
    return true;
  }
  function generate({centros,destinos,config={...DEFAULTS},fecha=dateKey(),inicio=1}) {
    validateConfig(config); checkDate(fecha);
    const list=validateCenters(centros,{allowLegacyCharacters:true}), lookup=new Map(list.map(c=>[c.codigo,c]));
    if (!Number.isSafeInteger(inicio) || inicio<1 || inicio>999999) fail('Número inicial: entero entre 1 y 999999.');
    if (!Array.isArray(destinos) || !destinos.length) fail('Selecciona al menos un destino con uno o más bultos.');
    const parcels=[], used=new Set();
    for (const d of destinos) {
      const c=lookup.get(d.codigo);
      if (!c) fail('Selecciona una dirección existente.');
      if (used.has(d.codigo)) fail(`Destino duplicado: ${c.nombreCentro}.`);
      used.add(d.codigo);
      if (!Number.isInteger(d.bultos) || d.bultos<1 || d.bultos>150) fail(`${c.nombreCentro}: introduce de 1 a 150 bultos enteros.`);
      const errors=centerErrors(c);
      if (errors.length) fail(`${c.nombreCentro}: ${errors.join(' ')}`);
      if (parcels.length+d.bultos>150) fail('Máximo 150 paquetes por archivo, según la pantalla de importación.');
      if (d.paquetes!==undefined && (!Array.isArray(d.paquetes) || d.paquetes.length>d.bultos)) fail('Paquetes no válidos.');
      for (let i=0;i<d.bultos;i++) {
        const medidas=parcelConfig(config,d.paquetes?.[i]);
        parcels.push({centro:c,medidas});
      }
    }
    if (inicio+parcels.length-1>999999) fail('Se ha superado el límite del contador de referencias.');
    const records=parcels.map(({centro:c,medidas},i)=>{
      // El campo 5 queda vacío, incluso con configuraciones de versiones anteriores.
      const row=Array(186).fill('');
      const set=(key,value)=>{row[F[key]-1]=value;};
      set('posicion',position(i,parcels.length));
      for (const key of ['estructura','producto','pais','modalidad','peso','largo','alto','ancho']) set(key,medidas[key]);
      for (const key of ['nombre','apellido1','apellido2']) set(key,normalizeName(c[key],config.normalizarEnie));
      for (const key of ['tipoVia','via','complemento','numero','localidad','provincia','cp','telefono']) set(key,c[key]);
      set('via',exportStreet(c));
      set('modalidad',deliveryMode(c));
      if(deliveryMode(c)==='LS') {
        set('producto',config.producto==='S0235'?'S0236':'S0133');
        set('oficinaElegida',c.oficinaElegida); set('sms',c.sms);
      }
      set('email',emailForExport(c.email));
      if (ADUANA.test(c.cp)) set('tipoEnvio',DOCUMENTOS);
      set('empresa',addressType(c)==='centro'?c.nombreCentro:''); set('totalBultos','01'); set('numeroBulto','01');
      set('referencia',`${config.prefijo}-${fecha}-${String(inicio+i).padStart(3,'0')}`);
      set('fin','E');
      return row;
    });
    validateRecords(records);
    const txt=records.map(r=>r.join('\t')).join('\r\n')+'\r\n';
    validateTXT(txt);
    const bytes=encode(txt,config.codificacion);
    return {records,txt,bytes,siguiente:inicio+records.length,referencias:records.map(r=>r[45])};
  }
  // Cantidad escrita en una casilla: vacío es 0; cualquier cosa que no sea un entero sin signo es NaN.
  function quantityFrom(value, badInput=false) {
    if (badInput) return NaN;
    if (value==='') return 0;
    return typeof value==='string' && /^\d+$/.test(value) ? Number(value) : NaN;
  }
  // Cantidades guardadas: solo enteros de 0 a 150, y 0 para las direcciones que no pueden recibir envíos.
  const PARCEL_FIELDS=['peso','largo','alto','ancho'];
  function parcelConfig(config,parcel) {
    if(parcel!=null && (typeof parcel!=='object' || Array.isArray(parcel))) fail('Medidas del paquete no válidas.');
    const result={...config};
    for(const key of PARCEL_FIELDS) if(parcel && Object.hasOwn(parcel,key)) result[key]=parcel[key];
    validateConfig(result);
    return result;
  }
  function cleanParcels(centros,draft,parcels,config) {
    const result={};
    if(parcels==null) return result;
    if(typeof parcels!=='object' || Array.isArray(parcels)) fail('Paquetes no válidos.');
    for(const c of centros) {
      const entries=parcels[c.codigo];
      if(entries===undefined || !draft[c.codigo]) continue;
      if(!Array.isArray(entries)) fail('Paquetes no válidos.');
      result[c.codigo]=entries.slice(0,draft[c.codigo]).map(p=>{
        parcelConfig(config,p);
        return p==null?null:Object.fromEntries(PARCEL_FIELDS.filter(k=>Object.hasOwn(p,k)).map(k=>[k,p[k]]));
      });
    }
    return result;
  }
  function cleanDraft(centros, draft) {
    const result={};
    if (!draft || typeof draft!=='object') return result;
    for (const c of centros) {
      const n=draft[c.codigo];
      if (Number.isInteger(n) && n>=0 && n<=150) result[c.codigo]=centerErrors(c).length?0:n;
    }
    return result;
  }
  // Resumen para revisar: un grupo por destino, con los datos tal como van en el TXT.
  function reviewGroups(records) {
    const groups=[], get=(r,k)=>r[F[k]-1];
    for (const r of records) {
      const destinatario=[get(r,'nombre'),get(r,'apellido1'),get(r,'apellido2')].filter(Boolean).join(' ');
      const direccion=[get(r,'tipoVia'),get(r,'via'),get(r,'numero'),get(r,'complemento')].filter(Boolean).join(' ');
      const key=[get(r,'empresa'),destinatario,direccion,get(r,'cp'),get(r,'modalidad'),get(r,'oficinaElegida'),get(r,'sms'),get(r,'producto'),...PARCEL_FIELDS.map(k=>get(r,k))].join('|'), last=groups.at(-1);
      if (last && last.key===key) { last.bultos++; last.hasta=get(r,'referencia'); continue; }
      groups.push({...Object.fromEntries(PARCEL_FIELDS.map(k=>[k,get(r,k)])),key,centro:get(r,'empresa')||destinatario,modalidad:get(r,'modalidad'),oficinaElegida:get(r,'oficinaElegida'),sms:get(r,'sms'),producto:get(r,'producto'),destinatario,direccion,cp:get(r,'cp'),localidad:get(r,'localidad'),
        provincia:get(r,'provincia'),documentos:get(r,'tipoEnvio')===DOCUMENTOS,bultos:1,desde:get(r,'referencia'),hasta:get(r,'referencia')});
    }
    return groups.map(({key,...g})=>g);
  }
  function validateCounters(counters) {
    if (!counters || typeof counters!=='object' || Array.isArray(counters)) fail('Contadores no válidos.');
    const result={};
    for (const [key,value] of Object.entries(counters)) {
      if (!/^[A-Z0-9-]{1,20}:\d{8}$/.test(key) || !Number.isInteger(value) || value<1 || value>1000000) fail('Contador de referencias no válido.');
      checkDate(key.slice(-8)); result[key]=value;
    }
    return result;
  }
  function mergeCounters(a,b) {
    const result=validateCounters(a);
    for (const [k,v] of Object.entries(validateCounters(b))) result[k]=Math.max(result[k]||1,v);
    return result;
  }
  return {VERSION,DEFAULTS,F,CENTER_FIELDS,REQUIRED,ADDRESS_TYPES,addressType,requiredFields,deliveryMode,exportStreet,centerErrors,validateCenters,planCenterImport,nextCode,TIPOS_VIA,validateConfig,dateKey,
    normalizeName,encode,validateRecords,validateTXT,generate,validateCounters,mergeCounters,
    parcelConfig,cleanParcels,quantityFrom,cleanDraft,reviewGroups};
});

