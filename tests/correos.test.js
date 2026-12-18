const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const C=require('../src/correos.js');
const base={codigo:'TEST-1',nombreCentro:'CENTRO DE PRUEBA',nombre:'MARÍA',apellido1:'CAMAÑO',apellido2:'TOURIÑAN',tipoVia:'C',via:'PRUEBA',numero:'1',complemento:'',cp:'01001',localidad:'A CORUÑA',provincia:'A CORUÑA',email:'',telefono:'',activo:true,validado:true};
const run=(n=1,c={},config={},extra={})=>C.generate({centros:[{...base,...c}],destinos:[{codigo:'TEST-1',bultos:n}],config:{...C.DEFAULTS,...config},fecha:'20261125',...extra});
test('un bulto: U',()=>assert.equal(run().records[0][0],'U'));
test('seis bultos: C R R R R F',()=>assert.deepEqual(run(6).records.map(r=>r[0]),['C','R','R','R','R','F']));
test('dos bultos: C F',()=>assert.deepEqual(run(2).records.map(r=>r[0]),['C','F']));
test('186 campos y 185 tabuladores en todas las líneas',()=>{for(const line of run(6).txt.trimEnd().split('\r\n')){assert.equal(line.split('\t').length,186);assert.equal((line.match(/\t/g)||[]).length,185);}});
test('CAMAÑO y TOURIÑAN se normalizan solo al exportar',()=>{const r=run().records[0];assert.equal(r[19],'CAMANO');assert.equal(r[20],'TOURINAN');assert.equal(base.apellido1,'CAMAÑO');});
test('ñ minúscula y nombres, sin eliminar tildes',()=>{const r=run(1,{nombre:'Begoña',apellido1:'Muñoz'}).records[0];assert.equal(r[18],'Begona');assert.equal(r[19],'Munoz');assert.equal(run().records[0][18],'MARÍA');});
test('normalización se puede desactivar',()=>assert.equal(run(1,{}, {normalizarEnie:false}).records[0][19],'CAMAÑO'));
test('A CORUÑA permanece y CP conserva cero inicial',()=>{const r=run().records[0];assert.equal(r[33],'A CORUÑA');assert.equal(r[34],'A CORUÑA');assert.equal(r[35],'01001');});
test('complemento y email opcionales vacíos',()=>{assert.equal(run().records[0][26],'');assert.equal(run().records[0][42],'');});
test('regresión Correos: bloquea email con tilde sin inventar otro ni omitirlo',()=>{assert.throws(()=>run(6,{email:'organización@example.com'}),/ASCII/);});
test('email confirmado por el usuario se exporta en los seis registros',()=>{const email='organizacion@example.com',r=run(6,{email});assert.ok(r.records.every(row=>row[42]===email));});
test('validador rechaza una fila alterada con email Unicode',()=>{const r=run().records;r[0][42]='organización@example.com';assert.throws(()=>C.validateRecords(r),/ASCII/);});
test('email ASCII mal formado no pasa al TXT',()=>{for(const email of ['a..b@example.com','.a@example.com','a@-example.com'])assert.throws(()=>run(1,{email}),/Correo/);});
test('agenda e importación rechazan tildes y ñ en emails',()=>{
  for(const email of ['josé@example.com','niño@example.com','ana@domínio.es']) {
    assert.ok(C.centerErrors({...base,email},false).some(s=>s.includes('ASCII')));
    assert.throws(()=>C.validateCenters([{...base,email}]),/ASCII/);
  }
  assert.doesNotThrow(()=>C.validateCenters([{...base,email:''}]));
});
test('rechaza todos los datos obligatorios vacíos',()=>{for(const k of ['nombreCentro','tipoVia','via','numero','cp','localidad','provincia']) assert.throws(()=>run(1,{[k]:''}),/obligatorio/);});
test('rechaza direcciones inactivas y pendientes',()=>{assert.throws(()=>run(1,{activo:false}),/inactiva/);assert.throws(()=>run(1,{validado:false}),/validar/);});
test('rechaza cantidades inválidas y remesa vacía',()=>{for(const n of [0,-1,1.5,151,NaN,Infinity])assert.throws(()=>run(n));assert.throws(()=>run(1,{}, {},{destinos:[]}));});
test('máximo 150 y contador continuo',()=>{const r=run(150,{}, {},{inicio:25});assert.equal(r.records.length,150);assert.equal(r.referencias[149],'VALIJA-20261125-174');assert.equal(r.siguiente,175);});
test('el límite aplica a la remesa completa',()=>assert.throws(()=>run(1,{}, {},{centros:[base,{...base,codigo:'TEST-2'}],destinos:[{codigo:'TEST-1',bultos:100},{codigo:'TEST-2',bultos:51}]}),/150/));
test('registro usa las posiciones oficiales y campos vacíos',()=>{const r=run().records[0];assert.deepEqual([r[1],r[2],r[4],r[13],r[14],r[22],r[37],r[45],r[48],r[49],r[50],r[51],r[52],r[185]],['2018v002','S0235','','01','01','CENTRO DE PRUEBA','ES','VALIJA-20261125-001','ST','1000','20','15','20','E']);assert.equal(r[3],'');assert.equal(r[162],'');});
test('sin encabezado, CRLF incluido al final y sin LF sueltos',()=>{const r=run(2);assert.ok(r.txt.startsWith('C\t2018v002\t'));assert.ok(r.txt.endsWith('\tE\r\n'));assert.ok(!r.txt.replace(/\r\n/g,'').includes('\n'));});
test('codificación Windows-1252 conserva Ñ con byte D1',()=>{const r=run();assert.ok(r.bytes.includes(0xD1));assert.equal(new TextDecoder('windows-1252').decode(r.bytes),r.txt);assert.notEqual(r.bytes[0],0xEF);});
test('UTF-8 y BOM opcional',()=>{const a=run(1,{}, {codificacion:'utf-8'}),b=run(1,{}, {codificacion:'utf-8-bom'});assert.equal(new TextDecoder().decode(a.bytes),a.txt);assert.deepEqual(Array.from(b.bytes.slice(0,3)),[239,187,191]);assert.equal(new TextDecoder().decode(b.bytes),b.txt);});
test('Windows-1252 rechaza caracteres irrepresentables sin sustituirlos',()=>{assert.throws(()=>run(1,{nombre:'李'}),/Windows-1252/);assert.doesNotThrow(()=>run(1,{nombre:'李'},{codificacion:'utf-8'}));});
test('Windows-1252 asigna símbolos europeos correctamente',()=>assert.deepEqual(Array.from(C.encode('€ŒŸ','windows-1252')),[128,140,159]));
test('rechaza tabuladores, saltos y controles en cualquier campo',()=>{for(const s of ['A\tB','A\nB','A\rB','A\u0000B','A\u2028B'])assert.throws(()=>run(1,{via:s}),/control/);});
test('longitudes, CP no numérico y CP numérico sin texto se rechazan',()=>{assert.throws(()=>run(1,{numero:'123456'}),/máximo/);assert.throws(()=>run(1,{cp:'1001'}),/cinco/);assert.throws(()=>run(1,{cp:1001}),/texto/);assert.throws(()=>run(1,{cp:'99000'}),/provincia/);});
test('no admite productos o perfiles sin implementar',()=>{for(const cfg of [{producto:'XXXXX'},{modalidad:'LS'},{pais:'PT'},{estructura:'2026v001'},{peso:'0'},{alto:'1.5'},{prefijo:'a\tb'}])assert.throws(()=>run(1,{},cfg));});
test('Canarias, Ceuta y Melilla salen como Documentos (campo 111 = 1)',()=>{
  for(const cp of ['35008','38001','51001','52001']){const r=run(2,{cp});assert.ok(r.records.every(row=>row[110]==='1'));assert.ok(r.records.every(row=>row.slice(111,156).every(v=>v==='')));}
  assert.equal(run(1,{cp:'15003'}).records[0][110],'','península sin datos de aduana');
  assert.equal(C.reviewGroups(run(1,{cp:'35008'}).records)[0].documentos,true);
});
test('el validador exige el tipo de envío correcto según el destino',()=>{
  let r=run(1,{cp:'35008'}).records;r[0][110]='';assert.throws(()=>C.validateRecords(r),/aduana/);
  r=run(1).records;r[0][110]='1';assert.throws(()=>C.validateRecords(r),/aduana/);
});
test('el validador detecta campos, marcas, fin, obligatorios y duplicados alterados',()=>{
  for(const mutate of [r=>r[0].pop(),r=>r[0][0]='R',r=>r[1][0]='C',r=>r[0][185]='',r=>{r[0][18]='';r[0][22]='';},r=>r[1][45]=r[0][45],r=>r[0][13]='02',r=>r[0][1]='bad',r=>r[0][25]='a\tb']) {const r=run(2).records;mutate(r);assert.throws(()=>C.validateRecords(r));}
});
test('el validador TXT rechaza LF, línea vacía y tabulador extra',()=>{const txt=run().txt;for(const bad of [txt.replace(/\r\n/g,'\n'),txt+'\r\n',txt.replace('\t','\t\t'),txt.slice(0,-2)])assert.throws(()=>C.validateTXT(bad));});
test('referencias únicas entre remesas del día',()=>{const a=run(6),b=run(6,{}, {},{inicio:a.siguiente});assert.equal(new Set([...a.referencias,...b.referencias]).size,12);});
test('contadores restaurados nunca retroceden',()=>assert.deepEqual(C.mergeCounters({'VALIJA:20261125':17},{'VALIJA:20261125':2,'VALIJA:20261126':4}),{'VALIJA:20261125':17,'VALIJA:20261126':4}));
test('fechas, referencias y códigos duplicados se rechazan',()=>{assert.throws(()=>run(1,{}, {},{fecha:'20260230'}));assert.throws(()=>run(2,{}, {},{inicio:999999}));assert.throws(()=>C.validateCenters([base,base]));assert.throws(()=>run(1,{}, {},{destinos:[{codigo:'TEST-1',bultos:1},{codigo:'TEST-1',bultos:1}]}));});
test('fecha de referencia utiliza Europe/Madrid',()=>assert.equal(C.dateKey(new Date('2026-11-24T23:30:00Z')),'20261125'));
test('agenda de ejemplo: genera un envío sin modificar datos',()=>{
  const centros=JSON.parse(fs.readFileSync(path.join(__dirname,'../data/centros.example.json'),'utf8'));
  const before=JSON.stringify(centros);
  const r=C.generate({centros,destinos:centros.map(c=>({codigo:c.codigo,bultos:1})),fecha:'20261125'});
  assert.equal(r.records.length,1);assert.equal(JSON.stringify(centros),before);
});
test('cantidades: vacío es 0 y solo se aceptan enteros sin signo',()=>{
  assert.equal(C.quantityFrom(''),0);assert.equal(C.quantityFrom('7'),7);assert.equal(C.quantityFrom('007'),7);
  for(const v of ['-','-1','1.5','1e2','abc',' 3',undefined])assert.ok(Number.isNaN(C.quantityFrom(v)),String(v));
  assert.ok(Number.isNaN(C.quantityFrom('',true)),'entrada que el navegador no entiende');
});
test('cantidades guardadas: centros bloqueados a 0 y valores raros fuera',()=>{
  const centros=[base,{...base,codigo:'TEST-2',activo:false},{...base,codigo:'TEST-3',validado:false},{...base,codigo:'TEST-4'}];
  assert.deepEqual(C.cleanDraft(centros,{'TEST-1':4,'TEST-2':7,'TEST-3':2,'TEST-4':1.5,'OTRO':3}),{'TEST-1':4,'TEST-2':0,'TEST-3':0});
  assert.deepEqual(C.cleanDraft(centros,null),{});
});
test('revisión: un grupo por destino con bultos y primera y última referencia',()=>{
  const centros=[base,{...base,codigo:'TEST-2',nombreCentro:'OTRO CENTRO',cp:'15003',localidad:'A CORUÑA'}];
  const r=C.generate({centros,destinos:[{codigo:'TEST-1',bultos:3},{codigo:'TEST-2',bultos:1}],fecha:'20261125',inicio:8});
  const g=C.reviewGroups(r.records);
  assert.equal(g.length,2);
  assert.deepEqual([g[0].centro,g[0].bultos,g[0].desde,g[0].hasta],['CENTRO DE PRUEBA',3,'VALIJA-20261125-008','VALIJA-20261125-010']);
  assert.deepEqual([g[1].centro,g[1].bultos,g[1].desde,g[1].hasta,g[1].cp],['OTRO CENTRO',1,'VALIJA-20261125-011','VALIJA-20261125-011','15003']);
  assert.equal(g[0].destinatario,'MARÍA CAMANO TOURINAN','los nombres salen como en el TXT');
  assert.equal(g[0].direccion,'C PRUEBA 1');
});
test('código interno automático: siguiente libre y sin reutilizar huecos',()=>{
  assert.equal(C.nextCode([]),'CENTRO-001');
  assert.equal(C.nextCode([base]),'CENTRO-001');
  assert.equal(C.nextCode([{codigo:'CENTRO-001'},{codigo:'CENTRO-007'},{codigo:'EJEMPLO-050'}]),'CENTRO-008');
});
test('centros importados sin código reciben uno automático y único',()=>{
  const list=C.validateCenters([{...base,codigo:'CENTRO-004'},{...base,codigo:''},{...base,codigo:undefined}]);
  assert.deepEqual(list.map(c=>c.codigo),['CENTRO-004','CENTRO-005','CENTRO-006']);
});
test('tipo de vía: solo los códigos de Correos',()=>{
  for(const t of ['C','AV','PLA','TRA','OTR'])assert.doesNotThrow(()=>run(1,{tipoVia:t}));
  for(const t of ['CL','PZ','c','XYZ'])assert.throws(()=>run(1,{tipoVia:t}),/Tipo de vía/);
  assert.doesNotThrow(()=>C.validateCenters([{...base,tipoVia:'CL'}]),'una agenda antigua se importa y queda pendiente de revisión');
  assert.ok(C.centerErrors({...base,tipoVia:'CL'}).some(e=>e.includes('Tipo de vía')));
});
test('favorito: se conserva al validar y por defecto es false',()=>{
  const [a,b]=C.validateCenters([{...base,favorito:true},{...base,codigo:'TEST-2'}]);
  assert.equal(a.favorito,true);assert.equal(b.favorito,false);
});
test('importar agenda combina por código, distingue cambios y conserva centros ausentes',()=>{
  const existing=C.validateCenters([
    {...base,codigo:'CENTRO-001'},
    {...base,codigo:'CENTRO-002'},
    {...base,codigo:'CENTRO-003'}
  ]);
  const plan=C.planCenterImport(existing,[
    {...existing[0],numero:'42'}, existing[1], {...base,codigo:''}
  ]);
  assert.deepEqual(plan.changes.map(({center,previous})=>[center.codigo,previous?.codigo]),[
    ['CENTRO-001','CENTRO-001'],['CENTRO-004',undefined]
  ]);
  assert.deepEqual(plan.merged,[{...existing[0],numero:'42'}, existing[1],existing[2],plan.imported[2]]);
  assert.notEqual(existing[0].numero,'42');
});
test('importar agenda reserva los códigos explícitos y rechaza duplicados',()=>{
  const current=C.validateCenters([{...base,codigo:'CENTRO-005'}]);
  const input=[{...base,codigo:''},{...base,codigo:'CENTRO-007'}];
  assert.deepEqual(C.planCenterImport(current,input).imported.map(c=>c.codigo),['CENTRO-008','CENTRO-007']);
  assert.throws(()=>C.planCenterImport(current,[input[1],input[1]]),/duplicado/);
});
test('caracteres de destinatario: rechaza el acento suelto del registro rechazado por Correos',()=>{
  const invalid={...base,nombreCentro:'CENTRO L´',apellido1:'L´'};
  assert.match(C.centerErrors(invalid,false).join(' '),/Nombre de la entidad:.*U\+00B4.*Primer apellido:.*U\+00B4/);
  assert.throws(()=>C.planCenterImport([base],[invalid]),/U\+00B4/);
  assert.throws(()=>run(1,invalid,{codificacion:'utf-8'}),/U\+00B4/);
  for(const key of ['nombre','apellido2','via','numero','complemento','localidad','provincia']) {
    assert.throws(()=>run(1,{[key]:'A💥'},{codificacion:'utf-8'}),/U\+1F4A5/);
  }
});
test('caracteres de destinatario: conserva agendas anteriores y bloquea solo centros afectados',()=>{
  const bad={...base,codigo:'TEST-2',apellido1:'L´'};
  const centros=C.validateCenters([base,bad],{allowLegacyCharacters:true});
  assert.equal(centros[1].apellido1,'L´');
  assert.deepEqual(C.cleanDraft(centros,{'TEST-1':1,'TEST-2':1}),{'TEST-1':1,'TEST-2':0});
  assert.equal(run(1,{}, {},{centros}).records.length,1);
  assert.throws(()=>run(1,{}, {},{centros,destinos:[{codigo:'TEST-2',bultos:1}]}),/U\+00B4/);
});
test('TXT: conserva tildes, apóstrofo recto y signos observados y rechaza alteraciones',()=>{
  const r=run(1,{nombreCentro:"L'HOSPITALET, CENTRO Á",apellido1:'GARCÍA-LÓPEZ',complemento:'PLANTA 1 – (A)'});
  assert.equal(r.records[0][C.F.empresa-1],"L'HOSPITALET, CENTRO Á");
  for(const field of ['empresa','apellido1','via']) {
    const rows=r.records.map(row=>row.slice());
    rows[0][C.F[field]-1]+='´';
    assert.throws(()=>C.validateTXT(rows[0].join('\t')+'\r\n'),/U\+00B4/);
  }
});


test('agendas anteriores conservan datos y se interpretan como centros',()=>{
  const [c]=C.validateCenters([base]);
  assert.equal(c.tipoDireccion,'centro');assert.equal(c.oficinaElegida,'');assert.equal(c.sms,'');
  for(const [k,v] of Object.entries(base))assert.equal(c[k],v);
  assert.deepEqual(C.generate({centros:[c],destinos:[{codigo:c.codigo,bultos:1}],fecha:'20261125'}).records,run().records);
});
const office={tipoDireccion:'correos',nombreCentro:'OFICINA PRUEBA',oficinaElegida:'0100001',sms:'612345678'};
test('oficina elegida: producto, modalidad, Codired y SMS correctos para ambos servicios',()=>{
  for(const [input,output] of [['S0235','S0236'],['S0132','S0133']]) {
    const r=run(1,office,{producto:input}).records[0];
    assert.equal(r[C.F.producto-1],output);assert.equal(r[C.F.modalidad-1],'LS');
    assert.equal(r[C.F.oficinaElegida-1],'0100001');assert.equal(r[C.F.sms-1],'612345678');
    assert.equal(r[C.F.empresa-1],'');assert.equal(r[C.F.via-1],'OFICINA PRUEBA · PRUEBA');
    assert.equal(r[C.F.nombre-1],'MARÍA');assert.equal(r[C.F.apellido2-1],'TOURINAN');
  }
});
test('banco: domicilio de sucursal a nombre del vendedor, sin campos de oficina elegida',()=>{
  const r=run(1,{...office,tipoDireccion:'banco',nombreCentro:'BANCO PRUEBA'}).records[0];
  assert.equal(r[C.F.modalidad-1],'ST');assert.equal(r[C.F.producto-1],'S0235');
  assert.equal(r[C.F.via-1],'BANCO PRUEBA · PRUEBA');assert.equal(r[C.F.empresa-1],'');
  assert.equal(r[C.F.oficinaElegida-1],'');assert.equal(r[C.F.sms-1],'');
});
test('los tres tipos mantienen los campos obligatorios de dirección',()=>{
  for(const tipoDireccion of Object.keys(C.ADDRESS_TYPES)) for(const key of C.requiredFields({tipoDireccion})) {
    if(key==='codigo')continue; // Automático al importar.
    assert.throws(()=>run(1,{...office,tipoDireccion,[key]:''}),/obligatorio/);
  }
});
test('oficina incompleta se guarda pendiente pero no se envía; formatos incorrectos se rechazan',()=>{
  const c={...base,...office,sms:'',oficinaElegida:''};
  assert.doesNotThrow(()=>C.validateCenters([c]));assert.throws(()=>run(1,c),/obligatorio/);
  for(const value of ['123456','12345678','abcdefg']) assert.throws(()=>run(1,{...office,oficinaElegida:value}),/oficina/);
  for(const value of ['912345678','61234567','+34612345678','612 345678']) assert.throws(()=>run(1,{...office,sms:value}),/SMS/);
  for(const tipoDireccion of ['',null,'otro'])assert.throws(()=>C.validateCenters([{...base,tipoDireccion}]),/tipo de dirección/);
});
test('TXT alterado rechaza combinaciones de producto/modalidad y datos de oficina inválidos',()=>{
  for(const [field,value] of [['producto','S0235'],['modalidad','ST'],['oficinaElegida',''],['sms',''],['sms','912345678']]) {
    const r=run(1,office).records;r[0][C.F[field]-1]=value;assert.throws(()=>C.validateRecords(r));
  }
});
test('remesa mixta y revisión conservan destinatarios y modalidades sin mezclar recogidas',()=>{
  const centros=[base,{...base,...office,codigo:'OFF-1'},{...base,tipoDireccion:'banco',codigo:'BANK-1',nombreCentro:'BANCO'}];
  const r=C.generate({centros,destinos:centros.map(c=>({codigo:c.codigo,bultos:2})),fecha:'20261125'});
  assert.deepEqual(r.records.map(r=>r[C.F.modalidad-1]),['ST','ST','LS','LS','ST','ST']);
  const groups=C.reviewGroups(r.records);assert.equal(groups.length,3);assert.equal(groups[1].oficinaElegida,'0100001');assert.equal(groups[1].sms,'612345678');
  assert.equal(new Set(r.referencias).size,6);
});
test('tipo y datos de oficina sobreviven exportación, restauración y actualización',()=>{
  const [c]=C.validateCenters([{...base,...office}]);
  assert.deepEqual(C.validateCenters(JSON.parse(JSON.stringify([c]))),[c]);
  const plan=C.planCenterImport([c],[{...c,sms:'712345678'}]);assert.equal(plan.merged[0].sms,'712345678');
});
test('nombre del punto de recogida más vía no se trunca al exportar',()=>{
  assert.throws(()=>run(1,{...office,nombreCentro:'A'.repeat(100)}),/juntos.*100/);
});
test('productos de juego con aduana no se declaran automáticamente como Documentos',()=>{
  for(const cp of ['35008','38001','51001','52001']) for(const tipoDireccion of ['banco','correos']) {
    assert.throws(()=>run(1,{...office,tipoDireccion,cp}),/aduanera/);
  }
});

test('ignora códigos etiquetadores antiguos conservando todas las columnas del TXT',()=>{
  const expected=run(2);
  assert.ok(expected.records.every(row=>row[4]===''));
  for(const etiquetador of ['9KAQ','AB12','',null]) {
    const config=JSON.parse(JSON.stringify({...C.DEFAULTS,etiquetador}));
    const result=run(2,{},config);
    assert.equal(result.txt,expected.txt);
    assert.equal(C.validateTXT(result.txt),true);
    assert.ok(result.txt.slice(0,-2).split('\r\n').every(line=>line.split('\t').length===186));
  }
});
test('no exporta código etiquetador con ningún producto ni modalidad',()=>{
  for(const producto of ['S0235','S0132']) for(const recipient of [{},office]) {
    const result=run(1,recipient,{producto,etiquetador:'9KAQ'});
    assert.equal(result.records[0][4],'');
    assert.equal(C.validateTXT(result.txt),true);
  }
});
test('validador rechaza un TXT alterado que incluya código etiquetador',()=>{
  const rows=run().records;rows[0][4]='9KAQ';
  assert.throws(()=>C.validateRecords(rows),/etiquetador/);
});

test('centro sin persona exporta empresa y tres campos personales vacíos',()=>{
  const c={nombre:'',apellido1:'',apellido2:''};
  const result=run(2,c);
  assert.deepEqual(result.records[0].slice(18,21),['','','']);
  assert.equal(result.records[0][22],base.nombreCentro);
  assert.equal(C.validateTXT(result.txt),true);
  assert.deepEqual(C.centerErrors({...base,...c}),[]);
  assert.equal(C.reviewGroups(result.records)[0].centro,base.nombreCentro);
});
test('Registro y nombres completos no necesitan apellidos separados',()=>{
  for(const nombre of ['Registro','Ana García López']) {
    const r=run(1,{nombre,apellido1:'',apellido2:''}).records[0];
    assert.deepEqual(r.slice(18,21),[nombre,'','']);
  }
});
test('bancos y oficinas admiten apellidos vacíos pero exigen nombre del vendedor',()=>{
  for(const tipoDireccion of ['banco','correos']) {
    const c={...office,tipoDireccion,nombre:'Ana García López',apellido1:'',apellido2:''};
    const r=run(1,c);
    assert.equal(r.records[0][22],'');
    assert.equal(C.validateTXT(r.txt),true);
    assert.throws(()=>run(1,{...c,nombre:''}),/Nombre.*obligatorio/);
    r.records[0][18]='';
    assert.throws(()=>C.validateRecords(r.records),/nombre o empresa/);
  }
});
test('importación normaliza campos personales omitidos sin bloquear centros',()=>{
  const c={...base};delete c.nombre;delete c.apellido1;delete c.apellido2;
  const [imported]=C.validateCenters([c]);
  assert.deepEqual(C.centerErrors(imported),[]);
  assert.deepEqual(C.cleanDraft([imported],{'TEST-1':2}),{'TEST-1':2});
});
