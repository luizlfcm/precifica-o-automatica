'use strict';

// ─── STATE ───────────────────────────────────────────────────────────────────
const state = {
  dados: { nome: '', categoria: '', volumeUnit: 0, unidade: 'ml', quant: 0 },
  insumos: [],
  emb: { frasco:0,tampa:0,gatilho:0,valvula:0,rotulo:0,lacre:0,caixa:0,etiquetas:0,outros:0 },
  op: { energia:0,agua:0,transporte:0,frete:0,comissoes:0,impostos:0,maodeobra:0,adm:0,outros:0 },
  pricing: { mode:'margem', margem:30, lucroUnit:0, taxa:0, perdas:0 },
  meta: 0,
  tab: 'dados',
};

let charts = {};
let deferredInstall = null;

// ─── UTILS ────────────────────────────────────────────────────────────────────
const fmt = n => (+(n||0)).toLocaleString('pt-BR',{style:'currency',currency:'BRL',minimumFractionDigits:2});
const fmtN = (n,d=2) => (+(n||0)).toLocaleString('pt-BR',{minimumFractionDigits:d,maximumFractionDigits:d});
const $ = id => document.getElementById(id);
const v = id => parseFloat($(id)?.value) || 0;
const s = id => $(id)?.value || '';
const uid = () => Math.random().toString(36).slice(2,9);
const esc = x => String(x??'').replace(/[&<>"']/g,v=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[v]));
const centsUp=x=>Math.ceil((x-1e-9)*100)/100;
const nn=x=>Number.isFinite(Number(x))&&Number(x)>=0?Number(x):0;
function calcPreco({quant,perdas,taxa,custoTotal,mode,margem,lucro}){
 const vendaveis=Math.floor(quant*(1-perdas/100)+1e-9);
 if(!Number.isInteger(quant)||quant<=0||vendaveis<=0||perdas<0||perdas>=100||taxa<0||taxa>=100||custoTotal<0||![perdas,taxa,custoTotal,margem,lucro].every(Number.isFinite)||(mode==='margem'&&(margem<0||margem+taxa>=100))||(mode==='lucro'&&lucro<0))return null;
 const custoUnit=custoTotal/vendaveis, t=taxa/100;
 const precoIdeal=centsUp(mode==='margem'?custoUnit/(1-t-margem/100):(custoUnit+lucro)/(1-t));
 const precoMinimo=centsUp(custoUnit/(1-t));
 if(!Number.isFinite(precoIdeal)||!Number.isFinite(precoMinimo))return null;
 const lucroUnit=Math.max(0,precoIdeal*(1-t)-custoUnit);
 return {vendaveis,custoUnit,precoIdeal,precoMinimo,lucroUnit,margem:precoIdeal>0?lucroUnit/precoIdeal*100:0,taxaVendas:precoIdeal*t*vendaveis,
 precoAtacado:Math.max(precoMinimo,centsUp(precoIdeal*.85)),precoRevendedor:Math.max(precoMinimo,centsUp(precoIdeal*.92)),precoPromocional:Math.max(precoMinimo,centsUp(precoIdeal*.93))};
}
function setAdvanced(k,value){state.pricing[k]=Number(value);renderPrecificacao()}
function validPricing(){return !!calcular().valido}


// ─── CALC ─────────────────────────────────────────────────────────────────────
function calcular() {
 const quant=Number(state.dados.quant), perdas=Number(state.pricing.perdas??0), taxa=Number(state.pricing.taxa??0);
 const custos=[...state.insumos.map(b=>Number(b.valor||0)),...Object.values(state.emb).map(Number),...Object.values(state.op).map(Number)];
 const sum=a=>a.reduce((x,y)=>x+nn(y),0);
 const totalIns=sum(state.insumos.map(b=>b.valor)),totalEmb=sum(Object.values(state.emb)),totalOp=sum(Object.values(state.op)),custoTotal=totalIns+totalEmb+totalOp;
 const p=custos.every(x=>Number.isFinite(x)&&x>=0)?calcPreco({quant,perdas,taxa,custoTotal,mode:state.pricing.mode,margem:Number(state.pricing.margem??0),lucro:Number(state.pricing.lucroUnit??0)}):null;
 const r=p||{vendaveis:0,custoUnit:0,precoIdeal:0,precoMinimo:0,lucroUnit:0,margem:0,taxaVendas:0,precoAtacado:0,precoRevendedor:0,precoPromocional:0};
 const lucroTotal=r.lucroUnit*r.vendaveis,faturamento=r.precoIdeal*r.vendaveis,markup=r.custoUnit>0?(r.precoIdeal/r.custoUnit-1)*100:0,roi=custoTotal+r.taxaVendas>0?lucroTotal/(custoTotal+r.taxaVendas)*100:0;
 const {volumeUnit,unidade}=state.dados;
 const custoLitro=volumeUnit>0&&(unidade==='ml'||unidade==='L')?r.custoUnit/(unidade==='ml'?volumeUnit/1000:volumeUnit):0;
 return {...r,totalIns,totalEmb,totalOp,custoTotal,lucroTotal,faturamento,markup,roi,custoLitro,valido:!!p&&custoTotal>0};
}

function getDiag(margem) {
  if (margem < 0)  return {cls:'diag-danger', icon:iconAlert(), titulo:'Prejuízo', msg:'Preço abaixo do custo. Revise imediatamente.'};
  if (margem < 15) return {cls:'diag-warning', icon:iconWarn(), titulo:'Margem Baixa', msg:'Produto pouco lucrativo. Reduza custos ou aumente o preço.'};
  if (margem < 30) return {cls:'diag-info', icon:iconInfo(), titulo:'Margem Razoável', msg:'Produto competitivo, mas há espaço para mais lucratividade.'};
  if (margem < 50) return {cls:'diag-success', icon:iconCheck(), titulo:'Margem Saudável', msg:'Boa rentabilidade. Produto bem posicionado.'};
  return {cls:'diag-success', icon:iconStar(), titulo:'Margem Excelente', msg:'Produto altamente rentável!'};
}

// ─── SVG ICONS ────────────────────────────────────────────────────────────────
const iconSvg = (path, extra='') => `<svg viewBox="0 0 24 24" ${extra}>${path}</svg>`;
const iconCalc  = () => iconSvg('<rect x="4" y="2" width="16" height="20" rx="2"/><line x1="8" y1="6" x2="16" y2="6"/><line x1="8" y1="10" x2="10" y2="10"/><line x1="14" y1="10" x2="16" y2="10"/><line x1="8" y1="14" x2="10" y2="14"/><line x1="14" y1="14" x2="16" y2="14"/><line x1="8" y1="18" x2="10" y2="18"/><line x1="14" y1="18" x2="16" y2="18"/>');
const iconPkg   = () => iconSvg('<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>');
const iconFlask = () => iconSvg('<path d="M9 3h6m-6 0v6L4 19a2 2 0 0 0 1.7 3h12.6a2 2 0 0 0 1.7-3L15 9V3M9 3H7m8 0h2"/>');
const iconBox   = () => iconSvg('<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>');
const iconGear  = () => iconSvg('<circle cx="12" cy="12" r="3"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14M4.93 4.93a10 10 0 0 0 0 14.14"/>');
const iconTag   = () => iconSvg('<path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/>');
const iconDash  = () => iconSvg('<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>');
const iconHist  = () => iconSvg('<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>');
const iconSave  = () => iconSvg('<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/>');
const iconPDF   = () => iconSvg('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/>');
const iconPlus  = () => iconSvg('<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>');
const iconTrash = () => iconSvg('<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6m4-6v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>');
const iconEdit  = () => iconSvg('<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>');
const iconCopy  = () => iconSvg('<rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>');
const iconSearch= () => iconSvg('<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>');
const iconReset = () => iconSvg('<polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 .49-4.68"/>');
const iconNew   = () => iconSvg('<path d="M12 5v14m-7-7h14"/>');
const iconAlert = () => iconSvg('<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>');
const iconWarn  = () => iconSvg('<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>');
const iconInfo  = () => iconSvg('<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>');
const iconCheck = () => iconSvg('<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>');
const iconStar  = () => iconSvg('<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>');
const iconTarget= () => iconSvg('<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>');
const iconTrend = () => iconSvg('<polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/>');

// ─── TAB NAVIGATION ───────────────────────────────────────────────────────────
const TABS = [
  {id:'dados',   label:'Produto',     icon:iconPkg},
  {id:'insumos', label:'Insumos',     icon:iconFlask},
  {id:'embalagem',label:'Embalagem',  icon:iconBox},
  {id:'operacional',label:'Operacional', icon:iconGear},
  {id:'precificacao',label:'Preços',  icon:iconTag},
  {id:'dashboard',label:'Dashboard',  icon:iconDash},
  {id:'historico',label:'Histórico',  icon:iconHist},
];

function renderNav() {
  $('nav-tabs').innerHTML = TABS.map(t => `
    <button class="nav-tab ${state.tab===t.id?'active':''}" onclick="goTab('${t.id}')">
      ${t.icon()} ${t.label}
    </button>
  `).join('');
}

function goTab(id) {
  state.tab = id;
  renderNav();
  document.querySelectorAll('.tab-content').forEach(el => el.classList.remove('active'));
  $('tab-'+id)?.classList.add('active');
  if (id === 'dashboard') renderDashboard();
  if (id === 'historico') renderHistorico();
}

// ─── TAB DADOS ────────────────────────────────────────────────────────────────
function renderDados() {
  $('tab-dados').innerHTML = `
    <div class="card">
      <div class="section-title">${iconPkg()} Dados do Produto</div>
      <div class="g2" style="margin-bottom:12px">
        <div class="field">
          <label>Nome do Produto *</label>
          <input id="nomeProduto" type="text" value="${esc(state.dados.nome)}" placeholder="Ex: Limpa Vidros Pro" oninput="state.dados.nome=this.value">
        </div>
        <div class="field">
          <label>Categoria</label>
          <select id="catProduto" onchange="state.dados.categoria=this.value">
            ${['','Limpeza Doméstica','Limpeza Industrial','Automotivo','Higiene Pessoal','Desinfetante','Detergente','Concentrado','Outro']
              .map(c=>`<option ${state.dados.categoria===c?'selected':''}>${c}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="g3">
        <div class="field">
          <label>Volume / Peso por Unidade</label>
          <input id="volumeUnit" type="number" value="${state.dados.volumeUnit||''}" placeholder="500" min="0" oninput="state.dados.volumeUnit=+this.value;updateInfo()">
        </div>
        <div class="field">
          <label>Unidade de Medida</label>
          <select id="unidadeMedida" onchange="state.dados.unidade=this.value;updateInfo()">
            ${[['ml','Mililitros (ml)'],['L','Litros (L)'],['g','Gramas (g)'],['kg','Quilos (kg)'],['un','Unidades (un)']]
              .map(([v,l])=>`<option value="${v}" ${state.dados.unidade===v?'selected':''}>${l}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label>Quantidade Produzida (lote)</label>
          <input id="quantProd" type="number" value="${state.dados.quant||''}" placeholder="100" min="1" oninput="state.dados.quant=+this.value;updateInfo()">
        </div>
      </div>
      <div id="info-lote"></div>
    </div>`;
  updateInfo();
}

function updateInfo() {
  const { volumeUnit, unidade, quant } = state.dados;
  const el = $('info-lote');
  if (!el) return;
  if (volumeUnit > 0 && quant > 0) {
    const total = (volumeUnit * quant).toLocaleString('pt-BR');
    el.innerHTML = `<div class="info-box">Volume total do lote: <strong>${total} ${unidade}</strong> em <strong>${quant} unidades</strong></div>`;
  } else {
    el.innerHTML = '';
  }
}

// ─── TAB INSUMOS ─────────────────────────────────────────────────────────────
function renderInsumos() {
  const total = state.insumos.reduce((a,b)=>a+(b.valor||0),0);
  $('tab-insumos').innerHTML = `
    <div class="card">
      <div class="section-title">${iconFlask()} Matérias-Primas e Insumos</div><p style="font-size:12px;margin-bottom:12px">Informe o custo proporcional à quantidade usada no lote (não o preço da embalagem inteira). Ex.: 200 g de um pacote de 1 kg por R$ 20 = R$ 4.</p>
      <div id="insumos-list">
        ${state.insumos.length === 0 ? `<div class="empty">${iconFlask()}<p>Nenhum insumo adicionado</p><small>Clique em "Adicionar Insumo"</small></div>` :
          state.insumos.map((ins,i) => renderInsumoRow(ins,i)).join('')}
      </div>
      <button class="btn btn-secondary" style="width:100%;justify-content:center;margin-top:8px" onclick="addInsumo()">
        ${iconPlus()} Adicionar Insumo
      </button>
      <div class="total-row">
        <span class="total-label">Total de Insumos</span>
        <span class="total-value">${fmt(total)}</span>
      </div>
    </div>`;
}

function renderInsumoRow(ins, i) {
  const unidades = ['g','kg','ml','L','un','cx','lt','%'];
  return `
    <div class="insumo-row">
      <div class="field">
        ${i===0?'<label>Nome do Insumo</label>':''}
        <input type="text" value="${esc(ins.nome)}" placeholder="Ex: Lauril Sulfato" oninput="state.insumos[${i}].nome=this.value">
      </div>
      <div class="field">
        ${i===0?'<label>Qtd</label>':''}
        <input type="number" value="${ins.qtd||''}" placeholder="0" min="0" oninput="state.insumos[${i}].qtd=+this.value">
      </div>
      <div class="field">
        ${i===0?'<label>Un</label>':''}
        <select onchange="state.insumos[${i}].unidade=this.value">
          ${unidades.map(u=>`<option ${ins.unidade===u?'selected':''}>${u}</option>`).join('')}
        </select>
      </div>
      <div class="field">
        ${i===0?'<label>Custo consumido no lote (R$)</label>':''}
        <input type="number" value="${ins.valor||''}" placeholder="0,00" min="0" step="0.01"
          oninput="state.insumos[${i}].valor=+this.value;updateInsumoTotal(${i},this.value)">
      </div>
      <div class="custo-badge" id="custo-ins-${i}">${fmt(ins.valor)}</div>
      <button class="btn btn-danger btn-icon" onclick="removeInsumo(${i})">${iconTrash()}</button>
    </div>`;
}

function updateInsumoTotal(i, val) {
  const el = $(`custo-ins-${i}`);
  if (el) el.textContent = fmt(parseFloat(val)||0);
  // update total
  const total = state.insumos.reduce((a,b)=>a+(b.valor||0),0);
  const totEl = document.querySelector('#tab-insumos .total-value');
  if (totEl) totEl.textContent = fmt(total);
}

function addInsumo() {
  state.insumos.push({id:uid(),nome:'',qtd:0,unidade:'g',valor:0});
  renderInsumos();
}

function removeInsumo(i) {
  state.insumos.splice(i,1);
  renderInsumos();
}

// ─── TAB EMBALAGEM ────────────────────────────────────────────────────────────
const EMB_CAMPOS = [
  ['frasco','Frasco'],['tampa','Tampa'],['gatilho','Gatilho / Bomba'],
  ['valvula','Válvula'],['rotulo','Rótulo'],['lacre','Lacre'],
  ['caixa','Caixa'],['etiquetas','Etiquetas'],['outros','Outros'],
];

function renderEmbalagem() {
  const total = Object.values(state.emb).reduce((a,b)=>a+(b||0),0);
  $('tab-embalagem').innerHTML = `
    <div class="card">
      <div class="section-title">${iconBox()} Custos de Embalagem</div><p style="font-size:12px;margin-bottom:12px">Preencha o valor total de cada item para o lote, não por unidade.</p>
      <div class="g3">
        ${EMB_CAMPOS.map(([k,l])=>`
          <div class="field">
            <label>${l} (R$)</label>
            <input type="number" value="${state.emb[k]||''}" placeholder="0,00" min="0" step="0.01"
              oninput="state.emb['${k}']=+this.value;updateEmbTotal()">
          </div>`).join('')}
      </div>
      <div class="total-row" id="emb-total-row">
        <span class="total-label">Total de Embalagem</span>
        <span class="total-value">${fmt(total)}</span>
      </div>
    </div>`;
}

function updateEmbTotal() {
  const total = Object.values(state.emb).reduce((a,b)=>a+(b||0),0);
  const el = document.querySelector('#tab-embalagem .total-value');
  if (el) el.textContent = fmt(total);
}

// ─── TAB OPERACIONAL ─────────────────────────────────────────────────────────
const OP_CAMPOS = [
  ['energia','Energia Elétrica'],['agua','Água'],['transporte','Transporte'],
  ['frete','Frete'],['comissoes','Comissões'],['impostos','Impostos'],
  ['maodeobra','Mão de Obra'],['adm','Adm. e Overhead'],['outros','Outros'],
];

function renderOperacional() {
  const total = Object.values(state.op).reduce((a,b)=>a+(b||0),0);
  $('tab-operacional').innerHTML = `
    <div class="card">
      <div class="section-title">${iconGear()} Custos Operacionais</div><p style="font-size:12px;margin-bottom:12px">Valores em reais para o lote. Se informar taxas sobre vendas em %, não duplique aqui.</p>
      <div class="g3">
        ${OP_CAMPOS.map(([k,l])=>`
          <div class="field">
            <label>${l} (R$)</label>
            <input type="number" value="${state.op[k]||''}" placeholder="0,00" min="0" step="0.01"
              oninput="state.op['${k}']=+this.value;updateOpTotal()">
          </div>`).join('')}
      </div>
      <div class="total-row">
        <span class="total-label">Total Operacional</span>
        <span class="total-value">${fmt(total)}</span>
      </div>
    </div>`;
}

function updateOpTotal() {
  const total = Object.values(state.op).reduce((a,b)=>a+(b||0),0);
  const el = document.querySelector('#tab-operacional .total-value');
  if (el) el.textContent = fmt(total);
}

// ─── TAB PRECIFICAÇÃO ─────────────────────────────────────────────────────────
function renderPrecificacao() {
  const r = calcular();
  const meta = state.meta;
  let metaHtml = '';
  if (meta > 0 && r.lucroUnit > 0) {
    const unid = Math.ceil(meta / r.lucroUnit);
    const { volumeUnit, unidade, quant } = state.dados;
    const litros = volumeUnit>0&&(unidade==='ml'||unidade==='L')
      ? (unid * (unidade==='ml'?volumeUnit/1000:volumeUnit)).toFixed(0) : null;
    metaHtml = `
      <div class="g3" style="margin-top:12px">
        <div class="metric-card"><div class="metric-label">Unidades a Vender</div><div class="metric-value blue">${unid.toLocaleString('pt-BR')}</div><div class="metric-sub">unidades/mês</div></div>
        ${litros?`<div class="metric-card"><div class="metric-label">Litros a Produzir</div><div class="metric-value">${litros} L</div></div>`:''}
        <div class="metric-card"><div class="metric-label">Faturamento Necessário</div><div class="metric-value green">${fmt(unid*r.precoIdeal)}</div></div>
      </div>`;
  }

  $('tab-precificacao').innerHTML = `
    <div class="card">
      <div class="section-title">${iconTag()} Estratégia de Precificação</div>
      <div class="toggle-wrap">
        <button class="toggle-opt ${state.pricing.mode==='margem'?'active':''}" onclick="setPricingMode('margem')">Margem de Lucro (%)</button>
        <button class="toggle-opt ${state.pricing.mode==='lucro'?'active':''}" onclick="setPricingMode('lucro')">Lucro por Unidade (R$)</button>
      </div>
      ${state.pricing.mode==='margem'?`
        <div class="field" style="max-width:280px">
          <label>Margem de Lucro Desejada (%)</label>
          <input type="number" value="${state.pricing.margem||''}" placeholder="30" min="0" max="99"
            onchange="state.pricing.margem=+this.value;renderPrecificacao()">
          <small style="color:var(--slate-400);font-size:11px;margin-top:4px">Margem calculada sobre a receita, após os custos e taxas informados. Não existe margem universal.</small>
        </div>`:
        `<div class="field" style="max-width:280px">
          <label>Lucro Desejado por Unidade (R$)</label>
          <input type="number" value="${state.pricing.lucroUnit||''}" placeholder="5,00" min="0" step="0.01"
            onchange="state.pricing.lucroUnit=+this.value;renderPrecificacao()">
        </div>`}
      <div class="g3" style="margin-top:15px">
        <div class="field"><label>Taxas sobre vendas (%)</label><input type="number" min="0" max="99.99" step=".01" value="${state.pricing.taxa??0}" onchange="setAdvanced('taxa',this.value)"></div>
        <div class="field"><label>Perdas do lote (%)</label><input type="number" min="0" max="99.99" step=".01" value="${state.pricing.perdas??0}" onchange="setAdvanced('perdas',this.value)"></div>
        <div class="metric-card"><div class="metric-label">Unidades vendáveis</div><div class="metric-value">${r.vendaveis}</div></div>
      </div><p style="font-size:12px;margin-top:8px">Taxas: cartão, marketplace, tributos/comissões sobre receita. Perdas reduzem unidades vendáveis sem reduzir o custo já gasto. Confirme todos os valores.</p>
      ${!r.valido?'<div class="info-box" role="alert">Preencha o lote e custos positivos. Margem + taxas deve ser menor que 100%; perdas devem deixar pelo menos uma unidade vendável.</div>':''}
      ${r.valido?`
        <div class="g4" style="margin-top:16px;padding-top:16px;border-top:1px solid var(--slate-200)">
          <div class="metric-card"><div class="metric-label">Custo/Unidade</div><div class="metric-value">${fmt(r.custoUnit)}</div></div>
          <div class="metric-card"><div class="metric-label">Preço Ideal</div><div class="metric-value blue">${fmt(r.precoIdeal)}</div></div>
          <div class="metric-card"><div class="metric-label">Lucro/Unidade</div><div class="metric-value green">${fmt(r.lucroUnit)}</div></div>
          <div class="metric-card"><div class="metric-label">Margem</div><div class="metric-value amber">${fmtN(r.margem,1)}%</div></div>
        </div>`:''}
    </div>

    <div class="card">
      <div class="section-title">${iconTarget()} Meta de Lucro Mensal</div>
      <div class="meta-quick">
        ${[1000,3000,5000,10000,20000].map(m=>`
          <button class="meta-chip ${state.meta===m?'active':''}" onclick="setMeta(${m})">${fmt(m)}</button>`).join('')}
        <button class="meta-chip ${state.meta===0?'active':''}" onclick="setMeta(0)">Sem meta</button>
      </div>
      <div class="field" style="max-width:280px">
        <label>Ou valor personalizado (R$)</label>
        <input type="number" value="${state.meta||''}" placeholder="Ex: 8.000" min="0"
          onchange="state.meta=+this.value;renderPrecificacao()">
      </div>
      ${metaHtml}
    </div>`;
}

function setPricingMode(m) {
  state.pricing.mode = m;
  renderPrecificacao();
}

function setMeta(v) {
  state.meta = v;
  renderPrecificacao();
}

// ─── TAB DASHBOARD ────────────────────────────────────────────────────────────
function renderDashboard() {
  const r = calcular();
  const el = $('tab-dashboard');

  if (!r.valido) {
    el.innerHTML = `<div class="card"><div class="empty">${iconDash()}<p>Dados insuficientes ou inválidos</p><small>Confira custos, lote, perdas, margem e taxas nas abas anteriores</small></div></div>`;
    return;
  }

  const diag = getDiag(r.margem);
  const nome = state.dados.nome || 'Produto';

  const scenHtml = ([['Conservador','#d97706',0.7],['Realista','#2563eb',1.0,true],['Otimista','#16a34a',1.4]]).map(([lbl,cor,fat,hl])=>`
    <div class="scenario-card ${hl?'highlight':''}">
      <div class="scenario-title" style="color:${cor}">${lbl}</div>
      ${[['Unidades',Math.round(r.vendaveis*fat).toLocaleString('pt-BR')],
         ['Faturamento',fmt(r.precoIdeal*Math.round(r.vendaveis*fat))],
         ['Lucro',fmt(r.lucroUnit*Math.round(r.vendaveis*fat))],
         ['Margem',fmtN(r.margem,1)+'%']].map(([k,v])=>`
        <div class="sc-row"><span>${k}</span><span class="sc-val">${v}</span></div>`).join('')}
    </div>`).join('');

  el.innerHTML = `
    <div class="hero-card">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:12px">
        <div>
          <div class="hero-label">Preço Ideal de Venda — ${esc(nome)}</div>
          <div class="hero-price">${fmt(r.precoIdeal)}</div>
          <div class="hero-chips">
            <span class="hero-chip">Custo: ${fmt(r.custoUnit)}/un</span>
            <span class="hero-chip">Margem: ${fmtN(r.margem,1)}%</span>
            <span class="hero-chip">Markup: ${fmtN(r.markup,1)}%</span>
          </div>
        </div>
        <div class="hero-right">
          <div class="hero-label">Lucro por Unidade</div>
          <div style="font-size:28px;font-weight:800">${fmt(r.lucroUnit)}</div>
          <div style="font-size:12px;opacity:.7;margin-top:4px">Retorno s/ custos: ${fmtN(r.roi,1)}%</div>
        </div>
      </div>
    </div>

    <div class="metric-grid">
      <div class="metric-card"><div class="metric-label">Custo Total</div><div class="metric-value">${fmt(r.custoTotal)}</div><div class="metric-sub">${r.vendaveis} unidades vendáveis</div></div>
      <div class="metric-card"><div class="metric-label">Custo/Unidade</div><div class="metric-value">${fmt(r.custoUnit)}</div></div>
      <div class="metric-card"><div class="metric-label">Lucro Total</div><div class="metric-value green">${fmt(r.lucroTotal)}</div></div>
      <div class="metric-card"><div class="metric-label">Faturamento</div><div class="metric-value blue">${fmt(r.faturamento)}</div></div>
      <div class="metric-card"><div class="metric-label">Retorno s/ custos</div><div class="metric-value ${r.roi>=20?'green':'amber'}">${fmtN(r.roi,1)}%</div></div>
      ${r.custoLitro>0?`<div class="metric-card"><div class="metric-label">Custo/Litro</div><div class="metric-value">${fmt(r.custoLitro)}</div></div>`:''}
    </div>

    <div class="card">
      <div class="section-title">${iconTag()} Tabela de Preços</div>
      <div class="price-grid">
        <div class="price-card"><div class="price-tag" style="color:var(--red)">⚠ Preço Mínimo</div><div class="price-val" style="color:var(--red)">${fmt(r.precoMinimo)}</div><div class="price-desc">Equilíbrio com taxas (sem lucro)</div></div>
        <div class="price-card highlight"><div class="price-tag" style="color:var(--blue)">★ Preço Ideal</div><div class="price-val" style="color:var(--blue)">${fmt(r.precoIdeal)}</div><div class="price-desc">Margem ${fmtN(r.margem,1)}%</div></div>
        <div class="price-card"><div class="price-tag" style="color:#0f766e">Atacado</div><div class="price-val" style="color:#0f766e">${fmt(r.precoAtacado)}</div><div class="price-desc">Até 15% abaixo do ideal, sem prejuízo</div></div>
        <div class="price-card"><div class="price-tag" style="color:var(--amber)">Revendedor</div><div class="price-val" style="color:var(--amber)">${fmt(r.precoRevendedor)}</div><div class="price-desc">Até 8% abaixo do ideal, sem prejuízo</div></div>
        <div class="price-card"><div class="price-tag" style="color:var(--slate-500)">Promocional</div><div class="price-val">${fmt(r.precoPromocional)}</div><div class="price-desc">Até 7% abaixo do ideal, sem prejuízo</div></div>
      </div>
    </div>

    <div class="card">
      <div class="section-title">${iconDash()} Composição de Custos</div><p style="font-size:12px;margin-bottom:10px">Taxas sobre a receita estimada: ${fmt(r.taxaVendas)}. Os gráficos de custo do lote excluem essas taxas.</p>
      <div class="chart-wrap"><canvas id="chart-custos"></canvas></div>
    </div>

    <div class="card">
      <div class="section-title">${iconDash()} Simulador de Cenários</div>
      <div class="scenario-grid">${scenHtml}</div>
      <div class="chart-wrap"><canvas id="chart-cenarios"></canvas></div>
    </div>

    <div class="card">
      <div class="section-title">${iconTrend()} Projeção 12 Meses</div>
      <div class="chart-wrap"><canvas id="chart-projecao"></canvas></div>
    </div>

    <div class="card">
      <div class="section-title">${iconCheck()} Diagnóstico Automático</div>
      <div class="diag ${diag.cls}">${diag.icon}<div><strong>${diag.titulo}</strong><br>${diag.msg}</div></div>
      ${r.roi>=50?`<div class="diag diag-success">${iconCheck()}<div>Retorno estimado — cada R$ 1,00 de custos retorna <strong>R$ ${fmtN(r.roi/100+1,2)}</strong></div></div>`:''}
    </div>`;

  setTimeout(() => {
    renderCharts(r);
  }, 60);
}

function renderCharts(r) {
  destroyCharts();
  const quant = state.dados.quant || 1;
  const meses = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];

  const ctx1 = $('chart-custos');
  if (ctx1 && r.custoTotal > 0) {
    charts.custos = new Chart(ctx1, {
      type:'doughnut',
      data:{ labels:['Insumos','Embalagem','Operacional'],
             datasets:[{data:[r.totalIns,r.totalEmb,r.totalOp],backgroundColor:['#3b82f6','#10b981','#f59e0b'],borderWidth:0}]},
      options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{position:'bottom',labels:{boxWidth:12,font:{size:12}}}}}
    });
  }

  const ctx2 = $('chart-cenarios');
  if (ctx2) {
    charts.cenarios = new Chart(ctx2, {
      type:'bar',
      data:{ labels:['Conservador','Realista','Otimista'],
             datasets:[
               {label:'Faturamento',data:[r.faturamento*.7,r.faturamento,r.faturamento*1.4].map(x=>+x.toFixed(2)),backgroundColor:'#bfdbfe'},
               {label:'Lucro',data:[r.lucroTotal*.7,r.lucroTotal,r.lucroTotal*1.4].map(x=>+x.toFixed(2)),backgroundColor:'#3b82f6'}
             ]},
      options:{responsive:true,maintainAspectRatio:false,
        plugins:{legend:{labels:{boxWidth:12,font:{size:12}}}},
        scales:{y:{ticks:{callback:v=>fmt(+v),font:{size:10}}}}}
    });
  }

  const ctx3 = $('chart-projecao');
  if (ctx3) {
    charts.projecao = new Chart(ctx3, {
      type:'line',
      data:{ labels:meses,
             datasets:[
               {label:'Faturamento',data:meses.map((_,i)=>+(r.faturamento*(1+i*.05)).toFixed(2)),
                borderColor:'#3b82f6',backgroundColor:'rgba(59,130,246,.1)',fill:true,tension:.4,pointRadius:3},
               {label:'Lucro',data:meses.map((_,i)=>+(r.lucroTotal*(1+i*.06)).toFixed(2)),
                borderColor:'#10b981',backgroundColor:'rgba(16,185,129,.08)',fill:true,tension:.4,pointRadius:3}
             ]},
      options:{responsive:true,maintainAspectRatio:false,
        plugins:{legend:{labels:{boxWidth:12,font:{size:12}}}},
        scales:{y:{ticks:{callback:v=>fmt(+v),font:{size:10}}}}}
    });
  }
}

function destroyCharts() {
  Object.values(charts).forEach(c => { try { c.destroy(); } catch(e){} });
  charts = {};
}

// ─── HISTÓRICO ────────────────────────────────────────────────────────────────
function getHistorico() {
  try { return JSON.parse(localStorage.getItem('prec_hist')||'[]'); } catch(e){ return []; }
}
function setHistorico(h) {
  try { localStorage.setItem('prec_hist', JSON.stringify(h)); return true; } catch(e){ alert('Não foi possível salvar neste navegador. Exporte o relatório antes de sair.'); return false; }
}

function renderHistorico() {
  const q = ($('hist-search')?.value||'').toLowerCase();
  const hist = getHistorico().filter(h => !q || h.nome.toLowerCase().includes(q) || (h.cat||'').toLowerCase().includes(q));
  const el = $('tab-historico');
  el.innerHTML = `
    <div class="card">
      <div class="section-title">${iconHist()} Histórico de Cálculos (${getHistorico().length})</div>
      <div class="search-box">
        ${iconSearch()}
        <input id="hist-search" type="text" value="${esc(q)}" placeholder="Pesquisar produto ou categoria..." onchange="renderHistorico()">
      </div>
      ${hist.length===0 ? `<div class="empty">${iconHist()}<p>${q?'Nenhum resultado':'Nenhum cálculo salvo'}</p><small>${q?'Tente outros termos':'Salve um cálculo para aparecer aqui'}</small></div>` :
        hist.map(h=>`
          <div class="hist-item">
            <div>
              <div class="hist-name">${esc(h.nome)}</div>
              <div class="hist-meta">${esc(h.cat||'—')} · ${esc(h.data)} · Custo: ${fmt(h.custoUnit)} · Preço: <strong>${fmt(h.precoIdeal)}</strong> · Margem: ${fmtN(h.margem,1)}%</div>
            </div>
            <div class="hist-actions">
              <button class="btn btn-secondary btn-sm" onclick="carregarHist(${h.id})" title="Editar">${iconEdit()} <span>Editar</span></button>
              <button class="btn btn-secondary btn-sm btn-icon" onclick="duplicarHist(${h.id})" title="Duplicar">${iconCopy()}</button>
              <button class="btn btn-danger btn-sm btn-icon" onclick="deletarHist(${h.id})" title="Excluir">${iconTrash()}</button>
            </div>
          </div>`).join('')}
    </div>`;
}

function salvar() {
  if (!state.dados.nome.trim()) { alert('Informe o nome do produto antes de salvar.'); return; }
  const r = calcular();
  if(!r.valido){alert('Confira os custos, lote, margem e taxas antes de salvar.');return}
  const hist = getHistorico();
  hist.unshift({
    id: Date.now(), nome: state.dados.nome, cat: state.dados.categoria,
    data: new Date().toLocaleDateString('pt-BR'),
    custoUnit: r.custoUnit, precoIdeal: r.precoIdeal, margem: r.margem,
    state: JSON.parse(JSON.stringify(state)),
  });
  if(setHistorico(hist)) alert('✓ Cálculo salvo neste navegador!');
}

function carregarHist(id) {
  const entry = getHistorico().find(h=>h.id===id);
  if (!entry?.state) return;
  Object.assign(state, entry.state);state.pricing={taxa:0,perdas:0,...state.pricing};
  renderAll();
  goTab('dashboard');
}

function duplicarHist(id) {
  const hist = getHistorico();
  const orig = hist.find(h=>h.id===id);
  if (!orig) return;
  hist.unshift({...orig, id:Date.now(), nome:orig.nome+' (cópia)', state:{...orig.state,dados:{...orig.state.dados,nome:orig.nome+' (cópia)'}}, data:new Date().toLocaleDateString('pt-BR')});
  setHistorico(hist);
  renderHistorico();
}

function deletarHist(id) {
  if (!confirm('Excluir este cálculo?')) return;
  setHistorico(getHistorico().filter(h=>h.id!==id));
  renderHistorico();
}

// ─── RESET ────────────────────────────────────────────────────────────────────
function resetar() {
  if (!confirm('Limpar tudo e começar do zero?')) return;
  state.dados = {nome:'',categoria:'',volumeUnit:0,unidade:'ml',quant:0};
  state.insumos = [];
  state.emb = {frasco:0,tampa:0,gatilho:0,valvula:0,rotulo:0,lacre:0,caixa:0,etiquetas:0,outros:0};
  state.op = {energia:0,agua:0,transporte:0,frete:0,comissoes:0,impostos:0,maodeobra:0,adm:0,outros:0};
  state.pricing = {mode:'margem',margem:30,lucroUnit:0,taxa:0,perdas:0};
  state.meta = 0;
  renderAll();
  goTab('dados');
}

// ─── PDF EXPORT ───────────────────────────────────────────────────────────────
function exportPDF() {
  const r = calcular();
  const nome = state.dados.nome || 'Produto';
  if(!r.valido){alert('Confira os dados antes de exportar.');return}
  const w = window.open('','_blank');
  if (!w){alert('Permita abrir uma nova janela para imprimir o relatório.');return}
  w.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>Precificação — ${esc(nome)}</title>
  <style>
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;padding:40px;color:#111;max-width:820px;margin:0 auto}
    h1{font-size:22px;font-weight:700;margin-bottom:4px}
    .sub{font-size:13px;color:#555;margin-bottom:28px}
    .hero{background:#1d4ed8;color:#fff;border-radius:14px;padding:24px 28px;margin-bottom:24px;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    .hero-lbl{font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:rgba(255,255,255,.7);margin-bottom:6px}
    .hero-price{font-size:36px;font-weight:800}
    .chips{display:flex;gap:8px;margin-top:10px;flex-wrap:wrap}
    .chip{background:rgba(255,255,255,.2);color:#fff;font-size:12px;padding:3px 12px;border-radius:20px}
    .grid{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:20px}
    h2{font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:.05em;color:#555;border-bottom:1px solid #eee;padding-bottom:6px;margin-bottom:10px}
    .row{display:flex;justify-content:space-between;font-size:13px;padding:4px 0;border-bottom:1px solid #f5f5f5}
    .val{font-weight:600}
    .ptable{display:grid;grid-template-columns:repeat(5,1fr);gap:10px;margin-top:8px}
    .pbox{border:1px solid #eee;border-radius:8px;padding:10px;text-align:center}
    .pbox-lbl{font-size:10px;color:#555;margin-bottom:4px}
    .pbox-val{font-size:15px;font-weight:700}
    footer{margin-top:40px;font-size:11px;color:#aaa;text-align:center;border-top:1px solid #eee;padding-top:16px}
  </style></head><body>
  <h1>Calculadora de Precificação</h1>
  <p class="sub">Relatório: ${new Date().toLocaleDateString('pt-BR',{dateStyle:'full'})} · ${esc(nome)} · ${esc(state.dados.categoria||'')}</p>
  <div class="hero">
    <div class="hero-lbl">Preço Ideal de Venda</div>
    <div class="hero-price">${fmt(r.precoIdeal)}</div>
    <div class="chips">
      <span class="chip">Custo/un: ${fmt(r.custoUnit)}</span>
      <span class="chip">Margem: ${fmtN(r.margem,1)}%</span>
      <span class="chip">Markup: ${fmtN(r.markup,1)}%</span>
      <span class="chip">Retorno s/ custos: ${fmtN(r.roi,1)}%</span>
      <span class="chip">Lucro/un: ${fmt(r.lucroUnit)}</span>
    </div>
  </div>
  <div class="grid">
    <div><h2>Composição de Custos</h2>
      <div class="row"><span>Insumos</span><span class="val">${fmt(r.totalIns)}</span></div>
      <div class="row"><span>Embalagem</span><span class="val">${fmt(r.totalEmb)}</span></div>
      <div class="row"><span>Operacional</span><span class="val">${fmt(r.totalOp)}</span></div>
      <div class="row" style="font-weight:700"><span>Custo Total</span><span class="val">${fmt(r.custoTotal)}</span></div>
      <div class="row"><span>Custo por Unidade</span><span class="val">${fmt(r.custoUnit)}</span></div>
      ${r.custoLitro>0?`<div class="row"><span>Custo por Litro</span><span class="val">${fmt(r.custoLitro)}</span></div>`:''}
    </div>
    <div><h2>Resultados</h2><div class="row"><span>Unidades vendáveis</span><span class="val">${r.vendaveis}</span></div><div class="row"><span>Taxas sobre vendas</span><span class="val">${fmt(r.taxaVendas)}</span></div>
      <div class="row"><span>Lucro por Unidade</span><span class="val" style="color:#16a34a">${fmt(r.lucroUnit)}</span></div>
      <div class="row"><span>Lucro Total (lote)</span><span class="val" style="color:#16a34a">${fmt(r.lucroTotal)}</span></div>
      <div class="row"><span>Faturamento</span><span class="val" style="color:#2563eb">${fmt(r.faturamento)}</span></div>
      <div class="row"><span>Margem de Lucro</span><span class="val">${fmtN(r.margem,1)}%</span></div>
      <div class="row"><span>Markup</span><span class="val">${fmtN(r.markup,1)}%</span></div>
      <div class="row"><span>Retorno s/ custos</span><span class="val">${fmtN(r.roi,1)}%</span></div>
    </div>
  </div>
  <h2>Tabela de Preços</h2>
  <div class="ptable">
    <div class="pbox"><div class="pbox-lbl" style="color:#dc2626">Mínimo</div><div class="pbox-val" style="color:#dc2626">${fmt(r.precoMinimo)}</div></div>
    <div class="pbox" style="border:2px solid #2563eb"><div class="pbox-lbl" style="color:#2563eb">★ Ideal</div><div class="pbox-val" style="color:#2563eb">${fmt(r.precoIdeal)}</div></div>
    <div class="pbox"><div class="pbox-lbl">Atacado</div><div class="pbox-val">${fmt(r.precoAtacado)}</div></div>
    <div class="pbox"><div class="pbox-lbl">Revendedor</div><div class="pbox-val">${fmt(r.precoRevendedor)}</div></div>
    <div class="pbox"><div class="pbox-lbl">Promocional</div><div class="pbox-val">${fmt(r.precoPromocional)}</div></div>
  </div>
  <footer>Calculadora de Precificação · ${new Date().getFullYear()}</footer>
  </body></html>`);
  w.document.close();
  setTimeout(() => w.print(), 500);
}

// ─── RENDER ALL ───────────────────────────────────────────────────────────────
function renderAll() {
  renderDados();
  renderInsumos();
  renderEmbalagem();
  renderOperacional();
  renderPrecificacao();
}

// ─── PWA INSTALL ──────────────────────────────────────────────────────────────
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  deferredInstall = e;
  $('install-banner')?.classList.add('show');
});

function installApp() {
  if (!deferredInstall) return;
  deferredInstall.prompt();
  deferredInstall.userChoice.then(() => {
    deferredInstall = null;
    $('install-banner')?.classList.remove('show');
  });
}

// ─── INIT ─────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  renderNav();
  renderAll();
  goTab('dados');

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
});
