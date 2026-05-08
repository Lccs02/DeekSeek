// App.js（React 核心文件）
import { useEffect, useMemo, useRef, useState } from 'react';
import './App.css';
import { apiRegister, apiLogin, apiSendMessage, apiSubmitEvaluation, apiCreateChatSession, apiGetMessages, apiFetchKBList, apiFetchLocalKB } from './api';

function FormulaBlock({ html, className }) {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current) {
      ref.current.innerHTML = html || '';
      const mj = window.MathJax;
      if (mj && mj.typesetPromise) mj.typesetPromise([ref.current]);
    }
  }, [html]);
  return <div ref={ref} className={className} />;
}

function KBManager({ onBack, accounts, setAccounts }) {
  const [filePreview, setFilePreview] = useState([]);
  const [importStats, setImportStats] = useState({ dup: 0, fmt: 0 });
  const [pageSize, setPageSize] = useState(10);
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ keyword: '' });
  const [sort, setSort] = useState({ key: 'createdAt', dir: 'desc' });
  const [data, setData] = useState([]);
  const [kbLoading, setKbLoading] = useState(false);
  const [kbError, setKbError] = useState('');
  const [form, setForm] = useState({ name: '', type: '', topic: '', level: '', content: '' });
  const [editingId, setEditingId] = useState(null);
  function stepsOf(name) {
    const n = String(name || '');
    const m = {
      '二次方程': ['标准化为 ax^2+bx+c=0', '识别 a、b、c', '计算判别式 Δ=b^2-4ac', '应用求根公式', '化简根并给出解集', '代回原式检验'],
      '一元一次方程': ['合并同类项与去括号', '移项并整理系数', '求解未知数', '代入原式检验'],
      '不等式': ['移项整理不等式', '因式分解或符号分析', '讨论区间符号', '写出解集并检验边界'],
      '勾股定理': ['判断直角条件', '列 a^2+b^2=c^2 或其变形', '代入已知量求未知边', '检验关系是否成立'],
      '导数': ['明确函数表达式与自变量', '选择并应用求导法则', '逐项求导并化简', '对关键点进行检验'],
      '积分': ['判断不定/定积分', '选择方法（换元/分部/拆分）', '计算并化简', '检查初值或积分边界'],
      '三角函数': ['识别目标量', '选用常用恒等式', '化简或代换', '求值或求解并检验'],
      '对数': ['确定定义域', '利用性质化简或换底', '求值或解方程', '结果合理性检查'],
      '指数函数': ['确定指数表达式', '等价变形或取对数', '求值或解方程', '验证解的有效性'],
      '因式分解': ['观察多项式结构', '选择提公因式/公式/分组法', '逐步分解', '乘回原式检验'],
      '平面几何': ['画示意图并标注', '列已知与求证', '选用定理推导', '计算并得出结论'],
      '立体几何': ['建立坐标或作投影', '标注空间关系', '选择定理推导', '计算与结论检验'],
      '概率': ['确定样本空间与事件', '选择模型（古典/几何/条件）', '计算并化简', '合理性检查'],
      '排列组合': ['分析分步或分类', '应用乘法/加法原理', '计算阶乘或组合数', '合并结果并检查重复'],
      '向量': ['确定向量坐标或分量', '进行加减与长度计算', '平行/垂直判别', '几何应用与检验'],
      '矩阵': ['确定矩阵维度', '进行基本运算', '行列式或逆的计算', '结果检验'],
      '函数': ['分析定义域与值域', '判断单调性与极值', '作图或性质应用', '求解并检验'],
      '数列': ['确认通项或递推式', '性质与单调性分析', '求和或极限', '验证首项与边界'],
      '圆的方程': ['化为标准式', '确定圆心与半径', '求交点或切线', '检验结论'],
      '直线方程': ['选用点斜/两点/斜截式', '求斜率截距', '求交点', '检验结论']
    };
    const s = m[n] || ['明确题意与条件', '选择合适方法', '计算与化简', '给出结论并检验'];
    return s;
  }
  useEffect(() => {
    let mounted = true;
    const pick = (o, keys) => {
      for (const k of keys) {
        const parts = String(k).split('.');
        let cur = o;
        for (const p of parts) {
          if (!cur || !(p in cur)) { cur = undefined; break; }
          cur = cur[p];
        }
        if (cur !== undefined && cur !== null) return cur;
      }
      return undefined;
    };
    const normalize = (it, i) => {
      const id = pick(it, ['id','_id']) || i + 1;
      const name = pick(it, ['title','name']) || '';
      const type = pick(it, ['category','type']) || '解法';
      const topicRaw = pick(it, ['keywords','tags','topic']) || '';
      const content = pick(it, ['content','intro','text','html']) || '';
      const createdAtRaw = pick(it, ['created_at','createdAt','updated_at','updatedAt']) || Date.now();
      const sourceUrlRaw = pick(it, ['source_url','sourceUrl','url','link']) || '';
      const topic = Array.isArray(topicRaw) ? topicRaw.join(',') : String(topicRaw||'');
      const createdAt = Number(new Date(createdAtRaw).getTime() || Date.now());
      return { id, name, type, topic, content, createdAt, sourceUrl: sourceUrlRaw };
    };
    const toList = r => {
      if (Array.isArray(r)) return r;
      const cands = [r.items, r.data, r.list, r.rows];
      for (const c of cands) if (Array.isArray(c)) return c;
      return [];
    };
    const load = async () => {
      setKbLoading(true);
      setKbError('');
      try {
        const local = await apiFetchLocalKB();
        let arr = Array.isArray(local) ? local.map(normalize) : toList(local).map(normalize);
        if (!arr.length) {
          const r = await apiFetchKBList(100);
          arr = toList(r).map(normalize);
        }
        if (mounted) setData(arr);
      } catch (e) {
        if (mounted) setKbError(String(e.message||e)||'加载失败');
      } finally {
        if (mounted) setKbLoading(false);
      }
    };
    load();
    return () => { mounted = false; };
  }, []);

  function handleFile(e) {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    const name = f.name.toLowerCase();
    if (name.endsWith('.csv') || name.endsWith('.txt')) {
      const reader = new FileReader();
      reader.onload = () => {
        const lines = String(reader.result).split(/\r?\n/).filter(Boolean).slice(0, 6);
        const preview = lines.map((line, idx) => ({ idx, cols: line.split(',') }));
        setFilePreview(preview);
        const dup = 0;
        const fmt = preview.reduce((acc, row) => acc + (row.cols.length < 3 ? 1 : 0), 0);
        setImportStats({ dup, fmt });
      };
      reader.readAsText(f);
    } else {
      setFilePreview([{ idx: 0, cols: ['当前暂不支持 .xlsx 预览，请上传 .csv/.txt'] }]);
      setImportStats({ dup: 0, fmt: 0 });
    }
  }

  function importData() {
    if (!filePreview.length) return;
    const added = filePreview.map((row, i) => ({
      id: data.length + i + 1,
      name: row.cols[0] || `导入项${i + 1}`,
      type: row.cols[1] || '解法',
      topic: row.cols[2] || '一元一次方程',
      level: row.cols[3] || '简单',
      content: row.cols.slice(4).join(',') || '导入内容',
      createdAt: Date.now()
    }));
    setData(prev => [...prev, ...added]);
    setFilePreview([]);
  }

  function addItem() {
    if (!form.name || !form.type || !form.topic || !form.level || !form.content) return;
    const item = { id: data.length + 1, ...form, createdAt: Date.now() };
    setData(prev => [item, ...prev]);
    setForm({ name: '', type: '', topic: '', level: '', content: '' });
  }

  function filtered() {
    let list = data.slice();
    if (filters.keyword) list = list.filter(x => (x.name + x.content).includes(filters.keyword));
    list.sort((a, b) => {
      const k = sort.key;
      const dir = sort.dir === 'asc' ? 1 : -1;
      const va = a[k];
      const vb = b[k];
      if (va < vb) return -1 * dir;
      if (va > vb) return 1 * dir;
      return 0;
    });
    return list;
  }

  const list = filtered();
  const total = list.length;
  const maxPage = Math.max(1, Math.ceil(total / pageSize));
  const pageClamped = Math.min(page, maxPage);
  const start = (pageClamped - 1) * pageSize;
  const pageData = list.slice(start, start + pageSize);

  function editRow(id) { setEditingId(id); }
  function saveRow(id, patch) {
    setData(prev => prev.map(x => (x.id === id ? { ...x, ...patch } : x)));
    setEditingId(null);
  }
  function deleteRow(id) {
    if (!window.confirm('确定删除该条数据？')) return;
    setData(prev => prev.filter(x => x.id !== id));
  }

  

  return (
    <div className="stack">
      <div className="card section">
        <div className="kb-section-title">知识库（只读）</div>
        <div className="kb-filters">
          <input className="kb-input" placeholder="关键词" value={filters.keyword} onChange={e=>{setFilters({...filters,keyword:e.target.value});setPage(1)}} />
          <select className="kb-select" value={pageSize} onChange={e=>{setPageSize(Number(e.target.value));setPage(1)}}>
            <option value={10}>每页 10 条</option>
            <option value={20}>每页 20 条</option>
            <option value={50}>每页 50 条</option>
          </select>
          <button className="btn" onClick={()=>setSort({key:'createdAt',dir:sort.dir==='asc'?'desc':'asc'})}>按录入时间排序</button>
          <button className="btn" onClick={()=>setSort({key:'name',dir:sort.dir==='asc'?'desc':'asc'})}>按名称排序</button>
        </div>
        <div className="kb-info">{kbLoading?'加载中…':(kbError||`总条数 ${total}`)}</div>
        <table className="kb-table">
          <thead>
            <tr>
              <th>名称</th><th>内容</th>
            </tr>
          </thead>
          <tbody>
            {pageData.map(row => (
              <tr key={row.id}>
                <td>{row.name}</td>
                <td>
                  {stepsOf(row.name).map((t, i) => (<div key={i}>{`第${['一','二','三','四','五','六','七','八','九','十'][i]||String(i+1)}步：${t}`}</div>))}
                  {row.sourceUrl ? <a href={row.sourceUrl} target="_blank" rel="noopener noreferrer">{row.sourceUrl}</a> : '链接暂缺'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="kb-pagination">
          <span>第 {pageClamped}/{maxPage} 页</span>
          <button className="btn" onClick={()=>setPage(Math.max(1,pageClamped-1))} disabled={pageClamped===1}>上一页</button>
          <button className="btn" onClick={()=>setPage(Math.min(maxPage,pageClamped+1))} disabled={pageClamped===maxPage}>下一页</button>
        </div>
      </div>
      <div className="card section">
        <div className="row">
          <button className="btn" onClick={onBack}>返回用户问答</button>
        </div>
      </div>
    </div>
  );
}

function App() {
  const [type, setType] = useState('basic');
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState({ text: '', cls: '' });
  const [conversation, setConversation] = useState([]);
  const [answer, setAnswer] = useState({ steps: [], result: '', trace: '', summary: '' });
  const [rating, setRating] = useState('');
  const [feedbackSubmitted, setFeedbackSubmitted] = useState(false);
  const [view, setView] = useState('login');
  const [navStatus, setNavStatus] = useState({ text: '', cls: '' });
  const [user, setUser] = useState(() => {
    try {
      const raw = localStorage.getItem('user');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [sessionHistory, setSessionHistory] = useState([]);
  const [userHistories, setUserHistories] = useState(() => {
    try {
      const raw = localStorage.getItem('userHistories');
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const [accounts, setAccounts] = useState(() => {
    try { const raw = localStorage.getItem('accounts'); return raw ? JSON.parse(raw) : {}; } catch { return {}; }
  });
  const [authMode, setAuthMode] = useState('login');
  const [authForm, setAuthForm] = useState({ username: '', password: '' });
  const [authStatus, setAuthStatus] = useState({ text: '', cls: '' });
  const [token, setToken] = useState(() => {
    try { return localStorage.getItem('token') || ''; } catch { return ''; }
  });
  const [sessionId, setSessionId] = useState(() => {
    try { return localStorage.getItem('sessionId') || ''; } catch { return ''; }
  });
  const [answerId, setAnswerId] = useState(0);
  const [historyKeyword, setHistoryKeyword] = useState('');
  const [stepsCollapsed, setStepsCollapsed] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [historyOnlyStar, setHistoryOnlyStar] = useState(false);
  const [historyOnlyPin, setHistoryOnlyPin] = useState(false);
  const [historyTagFilter, setHistoryTagFilter] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [toast, setToast] = useState({ text: '', cls: '', visible: false });
  const toastTimer = useRef(null);
  const submittingRef = useRef(false);

  const [settings, setSettings] = useState(() => {
    try {
      const raw = localStorage.getItem('settings');
      return raw ? JSON.parse(raw) : { detailMode: 'novice', formulaStyle: 'block', theme: 'light' };
    } catch {
      return { detailMode: 'novice', formulaStyle: 'block', theme: 'light' };
    }
  });
  const [studyProfile, setStudyProfile] = useState(() => {
    try {
      const raw = localStorage.getItem('studyProfile');
      return raw ? JSON.parse(raw) : { typeCounts: {}, topicCounts: {}, inaccurateCounts: {} };
    } catch {
      return { typeCounts: {}, topicCounts: {}, inaccurateCounts: {} };
    }
  });
  const [kbTypes, setKbTypes] = useState([]);
  const [kbNames, setKbNames] = useState([]);

  function imgUrl(name) {
    return `url(${encodeURI('/' + name)})`;
  }

  const count = question.length;
  const lines = question ? question.split('\n').length : 0;

  const showHint = /\^|sqrt|\\frac|\\sum|\\int|\\alpha|\\beta/.test(question);
  const suggestions = useMemo(() => [
    { label: 'x^2', insert: 'x^2' },
    { label: '\\sqrt{x}', insert: '\\sqrt{x}' },
    { label: '\\frac{a}{b}', insert: '\\frac{a}{b}' },
    { label: '\\int_0^1 f(x)\\,dx', insert: '\\int_0^1 f(x)\\,dx' },
    { label: '\\sum_{i=1}^n i', insert: '\\sum_{i=1}^n i' },
  ], []);
  useEffect(() => {
    let mounted = true;
    const pick = (o, keys) => {
      for (const k of keys) {
        const parts = String(k).split('.');
        let cur = o;
        for (const p of parts) {
          if (!cur || !(p in cur)) { cur = undefined; break; }
          cur = cur[p];
        }
        if (cur !== undefined && cur !== null) return cur;
      }
      return undefined;
    };
    const toList = r => {
      if (Array.isArray(r)) return r;
      const cands = [r.items, r.data, r.list, r.rows];
      for (const c of cands) if (Array.isArray(c)) return c;
      return [];
    };
    const loadTypes = async () => {
      try {
        const local = await apiFetchLocalKB();
        let arr = Array.isArray(local) ? local : toList(local);
        if (!arr.length) {
          const r = await apiFetchKBList(200);
          arr = toList(r);
        }
        const types = Array.from(new Set(arr.map(it => pick(it, ['category','type'])).filter(Boolean)));
        const names = Array.from(new Set(arr.map(it => pick(it, ['title','name'])).filter(Boolean)));
        if (mounted) { setKbTypes(types); setKbNames(names); }
      } catch {}
    };
    loadTypes();
    return () => { mounted = false; };
  }, []);

  function autoDetectName(text) {
    const s = String(text || '').toLowerCase();
    if (!s) return '';
    if (/一元二次|二次方程|x\^2|平方|抛物线/.test(s)) return '二次方程';
    if (/不等式|>=|<=|>|</.test(s)) return '不等式';
    if (/一元一次|线性方程|方程/.test(s)) return '一元一次方程';
    if (/勾股|直角|斜边/.test(s)) return '勾股定理';
    if (/导数|微分|d\/dx/.test(s)) return '导数';
    if (/积分|∫|积分号/.test(s)) return '积分';
    if (/三角|sin|cos|tan/.test(s)) return '三角函数';
    if (/对数|log|ln/.test(s)) return '对数';
    if (/指数|a\^x|指数函数/.test(s)) return '指数函数';
    if (/因式分解|分解/.test(s)) return '因式分解';
    if (/平面几何|几何图形|角度|三角形|四边形/.test(s)) return '平面几何';
    if (/立体几何|空间|棱柱|棱锥|球体|圆柱|圆锥/.test(s)) return '立体几何';
    if (/概率|事件|样本空间|贝叶斯|条件概率/.test(s)) return '概率';
    if (/排列|组合|全排列|nCk|nPk/.test(s)) return '排列组合';
    if (/向量|矢量|内积|外积/.test(s)) return '向量';
    if (/矩阵|行列式|逆矩阵|特征值/.test(s)) return '矩阵';
    if (/函数|值域|定义域|单调|极值|复合函数/.test(s)) return '函数';
    if (/数列|通项|递推|求和|极限/.test(s)) return '数列';
    if (/圆的方程|圆心|半径|圆/.test(s)) return '圆的方程';
    if (/直线方程|斜率|截距|直线/.test(s)) return '直线方程';
    return '';
  }
  useEffect(() => {
    const n = autoDetectName(question);
    if (n && kbNames.includes(n) && type !== n) setType(n);
  }, [question, kbNames]);

  useEffect(() => {
    if (answer.steps.length || answer.result) {
      const mj = window.MathJax;
      if (mj && mj.typesetPromise) mj.typesetPromise();
    }
  }, [answer]);

  useEffect(() => {
    try { localStorage.setItem('user', JSON.stringify(user)); } catch {}
  }, [user]);
  useEffect(() => {
    try { localStorage.setItem('userHistories', JSON.stringify(userHistories)); } catch {}
  }, [userHistories]);
  useEffect(() => {
    try { localStorage.setItem('accounts', JSON.stringify(accounts)); } catch {}
  }, [accounts]);
  useEffect(() => {
    try { localStorage.setItem('settings', JSON.stringify(settings)); } catch {}
  }, [settings]);
  useEffect(() => {
    try { localStorage.setItem('studyProfile', JSON.stringify(studyProfile)); } catch {}
  }, [studyProfile]);

  function insertAtCursor(text) {
    const el = document.getElementById('question-input');
    if (!el) return;
    const st = el.selectionStart || 0;
    const en = el.selectionEnd || 0;
    const v = question;
    const nv = v.slice(0, st) + text + v.slice(en);
    setQuestion(nv);
    setTimeout(() => {
      el.focus();
      el.selectionStart = el.selectionEnd = st + text.length;
    }, 0);
  }

  function bubble(text, kind) {
    const t = String(text || '').trim();
    if (!t) return;
    setConversation(prev => {
      const last = prev[prev.length - 1];
      if (last && last.kind === kind && String(last.text || '').trim() === t) return prev;
      return [...prev, { text: t, kind }];
    });
  }

  function showToast(text, cls = 'status-error') {
    setToast({ text, cls, visible: true });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => {
      setToast({ text: '', cls: '', visible: false });
    }, 2000);
  }

  function pick(obj, paths) {
    for (const p of paths) {
      const parts = String(p).split('.');
      let cur = obj;
      for (const k of parts) {
        if (!cur || !(k in cur)) { cur = undefined; break; }
        cur = cur[k];
      }
      if (cur !== undefined && cur !== null && String(cur).trim() !== '') return cur;
    }
    return '';
  }
  function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

  async function submit() {
    if (loading || submittingRef.current) return;
    const v = question.trim();
    if (!v) {
      showToast('请先输入问题', 'status-error');
      return;
    }
    setFeedbackSubmitted(false);
    submittingRef.current = true;
    setLoading(true);
    setStatus({ text: '正在检索知识库 + 生成解答...', cls: 'status-loading' });
    bubble(v, 'user');
    try {
      updateProfileOnAsk(v, type);
      let sid = sessionId;
      if (!sid) {
        const sResp = await apiCreateChatSession(token);
        sid =
          (sResp && (sResp.sessionId ||
                     (sResp.data && sResp.data.sessionId) ||
                     (sResp.payload && sResp.payload.sessionId)
          )) || '';
        if (!sid) throw new Error('创建会话失败，请稍后重试');
        setSessionId(sid);
        try { localStorage.setItem('sessionId', sid); } catch {}
      }
      const payload = { content: v, type };
      let resp, sidUsed = sid;
      try {
        resp = await apiSendMessage(sid, payload, token);
      } catch (err) {
        const msg = String(err.message || err) || '';
        if (/会话未找到|session[^]*not[^]*found/i.test(msg)) {
          const s2 = await apiCreateChatSession(token);
          const sid2 =
            (s2 && (s2.sessionId ||
                   (s2.data && s2.data.sessionId) ||
                   (s2.payload && s2.payload.sessionId)
            )) || '';
          if (!sid2) throw err;
          setSessionId(sid2);
          try { localStorage.setItem('sessionId', sid2); } catch {}
          sidUsed = sid2;
          resp = await apiSendMessage(sidUsed, payload, token);
        } else {
          throw err;
        }
      }
      const aid = Number(
        (resp && (resp.answerId || resp.id || (resp.answer && resp.answer.id))) ||
        (resp && resp.data && (resp.data.answerId || (resp.data.answer && resp.data.answer.id))) ||
        (resp && resp.payload && (resp.payload.answerId || (resp.payload.answer && resp.payload.answer.id))) ||
        0
      ) || 0;
      setAnswerId(aid);
      const dSteps = pick(resp, ['steps','answer.steps','data.steps','payload.steps','result.steps']);
      const dResult = pick(resp, ['result','answer.result','data.result','payload.result','text','raw','content','html','model_response','modelResponse','parsed_answer','parsedAnswer']);
      const dSummary = pick(resp, ['summary','answer.summary','data.summary','payload.summary','result','text','raw','content','html','model_response','modelResponse','parsed_answer','parsedAnswer']);
      const dTrace = pick(resp, ['trace','answer.trace','data.trace','payload.trace']);
      const d = {
        steps: Array.isArray(dSteps) ? dSteps : (dSteps ? [dSteps] : []),
        result: dResult || '',
        trace: dTrace || '',
        summary: dSummary || ''
      };
      const valid = Boolean(
        (d.result && String(d.result).trim()) ||
        (d.summary && String(d.summary).trim()) ||
        (Array.isArray(d.steps) && d.steps.length > 0)
      );
      if (valid) {
        setAnswer(d);
        addHistoryItem(v, d, type, aid);
        setStatus({ text: '解答完成', cls: 'status-success' });
      } else {
        let got = '';
        for (let i = 0; i < 6 && !got; i++) {
          try {
            const msgs = await apiGetMessages(sidUsed, token);
            if (Array.isArray(msgs) && msgs.length) {
              const last = [...msgs].reverse().find(m => {
                const role = pick(m, ['role','type']);
                const text = pick(m, ['content','text','message','html']);
                return (!!text && (!role || /assistant|system/i.test(String(role))));
              }) || msgs[msgs.length-1];
              const text = last ? pick(last, ['content','text','message','html']) : '';
              if (text) got = text;
            }
          } catch {}
          if (!got) await sleep(500);
        }
        if (got) {
          const nd = { steps: [], result: got, trace: '', summary: got };
          setAnswer(nd);
          addHistoryItem(v, nd, type, aid);
          setStatus({ text: '解答完成', cls: 'status-success' });
          return;
        }
        setAnswer({ steps: [], result: '', trace: '', summary: '' });
        bubble('系统暂未返回有效内容，请稍后重试', 'system');
        const msg = pick(resp, ['message','error']) || '后端未返回内容或解析失败';
        setStatus({ text: msg, cls: 'status-error' });
        if (msg && msg !== '后端未返回内容或解析失败') showToast(msg, 'status-error');
      }
    } catch (e) {
      const msg = String(e.message || e) || '系统繁忙，请稍后再试';
      setStatus({ text: '', cls: '' });
      showToast(msg, 'status-error');
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  }

  function rate(r) {
    setRating(r);
  }

  async function submitFeedback() {
    if (!rating || feedbackSubmitted) return;
    if (!token) { setStatus({ text: '请先登录后再提交反馈', cls: 'status-error' }); return; }
    if (!answerId || answerId <= 0 || !question || !(answer.summary || '')) {
      setStatus({ text: '缺少有效答案，无法提交反馈', cls: 'status-error' });
      return;
    }
    try {
      const numRating = rating==='accurate' ? 5 : rating==='average' ? 3 : rating==='inaccurate' ? 1 : 3;
      const payload = {
        sessionId,
        userRating: Number(numRating),
        question,
        summary: answer.summary || '',
        answerId
      };
      await apiSubmitEvaluation(payload, token);
      if (rating === 'inaccurate') updateProfileOnFeedbackInaccurate(question, type);
      setFeedbackSubmitted(true);
      setStatus({ text: '反馈已提交', cls: 'status-success' });
    } catch (e) {
      const msg = String(e.message || e) || '提交失败，请重试';
      setStatus({ text: '', cls: '' });
      showToast(msg, 'status-error');
    }
  }

  function detectTopic(q, t) {
    const s = String(q || '').toLowerCase();
    if (/一元二次|二次方程|x\\^2|\\^2|平方|抛物线/.test(s)) return '一元二次方程';
    if (/不等式|>=|<=|>|</.test(s)) return '不等式';
    if (/方程|=/.test(s)) return '一元一次方程';
    if (t === '二次方程') return '一元二次方程';
    if (t === '不等式') return '不等式';
    return '基本回答';
  }
  function updateProfileOnAsk(q, t) {
    const topic = detectTopic(q, t);
    setStudyProfile(prev => {
      const tc = { ...(prev.typeCounts||{}) };
      const tp = { ...(prev.topicCounts||{}) };
      tc[t] = (tc[t] || 0) + 1;
      tp[topic] = (tp[topic] || 0) + 1;
      return { ...prev, typeCounts: tc, topicCounts: tp };
    });
  }
  function updateProfileOnFeedbackInaccurate(q, t) {
    const topic = detectTopic(q, t);
    setStudyProfile(prev => {
      const ic = { ...(prev.inaccurateCounts||{}) };
      ic[topic] = (ic[topic] || 0) + 1;
      return { ...prev, inaccurateCounts: ic };
    });
  }
  function goToSettings() { setView('settings'); setNavStatus({ text: '', cls: '' }); }
  function goToArchive() { setView('archive'); setNavStatus({ text: '', cls: '' }); }
  function goToKB() {
    const p = window.prompt('请输入管理员密码');
    if (p === 'admin123') {
      setView('kb');
      setNavStatus({ text: '', cls: '' });
    } else {
      setNavStatus({ text: '管理员密码错误', cls: 'status-error' });
    }
  }
  function goToQA() { setView('qa'); setNavStatus({ text: '', cls: '' }); }
  function goToHome() { setView('home'); setNavStatus({ text: '', cls: '' }); }
  function goToHelp() { setView('help'); setNavStatus({ text: '', cls: '' }); }
  function goToHistory() { setView('history'); setNavStatus({ text: '', cls: '' }); }
  function goToLogin() { setView('login'); setNavStatus({ text: '', cls: '' }); }
  function logout() {
    setUser(null);
    setToken('');
    setSessionId('');
    try {
      localStorage.removeItem('user');
      localStorage.removeItem('token');
      localStorage.removeItem('sessionId');
    } catch {}
    setView('login');
  }

  function getHistory() {
    if (user && user.username) return userHistories[user.username] || [];
    return sessionHistory;
  }
  function addHistoryItem(q, d, t, aid) {
    const item = { id: Date.now(), q, summary: d.summary, time: Date.now(), type: t, answerId: aid || answerId, star: false, pinned: false, tags: [] };
    setSessionHistory(prev => [item, ...prev]);
    if (user && user.username) {
      setUserHistories(prev => {
        const list = prev[user.username] || [];
        const next = [item, ...list];
        return { ...prev, [user.username]: next };
      });
    }
  }
  function updateHistoryItemById(id, updater) {
    setSessionHistory(prev => prev.map(x => x.id === id ? { ...x, ...updater(x) } : x));
    if (user && user.username) {
      setUserHistories(prev => {
        const list = prev[user.username] || [];
        const next = list.map(x => x.id === id ? { ...x, ...updater(x) } : x);
        return { ...prev, [user.username]: next };
      });
    }
  }
  function toggleStar(item) { updateHistoryItemById(item.id, x => ({ star: !x.star })); }
  function togglePin(item) { updateHistoryItemById(item.id, x => ({ pinned: !x.pinned })); }
  function saveTags(item, tagsText) {
    const arr = String(tagsText||'').split(',').map(s=>s.trim()).filter(Boolean);
    updateHistoryItemById(item.id, _ => ({ tags: arr }));
  }
  function openConfirmDelete() { setConfirmOpen(true); }
  function closeConfirmDelete() { setConfirmOpen(false); }
  function confirmDelete() { closeConfirmDelete(); clearHistory(); }

  useEffect(() => {
    if (!confirmOpen) return;
    const h = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); closeConfirmDelete(); }
      if (e.key === 'Enter') { e.preventDefault(); confirmDelete(); }
    };
    document.addEventListener('keydown', h);
    return () => document.removeEventListener('keydown', h);
  }, [confirmOpen]);
  function reAsk(item) {
    setView('qa');
    setQuestion(item.q);
    setType(item.type || 'basic');
    setTimeout(() => submit(), 0);
  }
  function keyIndices(arr) {
    const ks = [];
    for (let i = 0; i < arr.length; i++) {
      const t = String(arr[i] || '');
      if (/(因此|所以|解得|结论|得到|综上)/.test(t)) ks.push(i);
    }
    if (arr.length > 0) return Array.from(new Set([0, ...ks, arr.length - 1]));
    return [];
  }
  function toggleSteps() {
    setStepsCollapsed(p => !p);
  }
  function fillExample() {
    setType('二次方程');
    setQuestion('求解二次方程 x^2 - 2x - 3 = 0，并给出函数图。');
    setStepsCollapsed(false);
    setStatus({ text: '已填充示例题，可直接提交测试', cls: 'status-success' });
  }
  function speakAnswer() {
    const synth = window.speechSynthesis;
    if (!synth) { showToast('不支持朗读', 'status-error'); return; }
    if (speaking) { try { synth.cancel(); } catch {} setSpeaking(false); return; }
    const text = String((answer.summary || answer.result || '')).replace(/<[^>]+>/g, ' ');
    if (!text.trim()) { showToast('暂无可朗读内容', 'status-error'); return; }
    const u = new SpeechSynthesisUtterance(text);
    const vs = synth.getVoices();
    const zh = Array.isArray(vs) ? vs.find(v => /zh|Chinese|中文/i.test(String(v.lang||v.name||''))) : null;
    if (zh) u.voice = zh;
    u.rate = 1;
    u.pitch = 1;
    u.onend = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    setSpeaking(true);
    synth.speak(u);
  }

  function parseQuadraticCoeffs(text) {
    if (!text) return null;
    const s = String(text).replace(/\s+/g,'').replace(/＝/g,'=').toLowerCase();
    const left = s.split('=')[0] || s;
    const m = left.match(/([+-]?\d*\.?\d*)x\^?2([+-]\d*\.?\d*)x([+-]\d*\.?\d*)/i);
    if (!m) return null;
    const fix = v => {
      if (v === '' || v === '+') return 1;
      if (v === '-') return -1;
      return Number(v);
    };
    const a = fix(m[1]);
    const b = Number(m[2]);
    const c = Number(m[3]);
    if ([a,b,c].some(x => Number.isNaN(x))) return null;
    return { a, b, c };
  }

  function FunctionPlot({ a = 1, b = 0, c = 0, width = 320, height = 200 }) {
    const ref = useRef(null);
    useEffect(() => {
      const canvas = ref.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0,0,width,height);
      const scale = 15;
      const originX = width/2;
      const originY = height/2;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0,0,width,height);
      ctx.strokeStyle = '#e5e7eb';
      ctx.lineWidth = 1;
      for (let x = 0; x <= width; x += 30) {
        ctx.beginPath(); ctx.moveTo(x,0); ctx.lineTo(x,height); ctx.stroke();
      }
      for (let y = 0; y <= height; y += 30) {
        ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(width,y); ctx.stroke();
      }
      ctx.strokeStyle = '#374151';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0,originY);
      ctx.lineTo(width,originY);
      ctx.moveTo(originX,0);
      ctx.lineTo(originX,height);
      ctx.stroke();
      ctx.strokeStyle = '#2563eb';
      ctx.lineWidth = 2;
      ctx.beginPath();
      let first = true;
      for (let px = 0; px <= width; px++) {
        const x = (px - originX) / scale;
        const y = a*x*x + b*x + c;
        const py = originY - y * scale;
        if (first) { ctx.moveTo(px, py); first = false; } else { ctx.lineTo(px, py); }
      }
      ctx.stroke();
    }, [a,b,c,width,height]);
    return <canvas ref={ref} width={width} height={height} style={{ width, height, border:'1px solid var(--border)', borderRadius:8 }} />;
  }
  function exportHistory() {
    const list = getHistory();
    const text = list.map(it => `[${new Date(it.time).toLocaleString()}] ${it.q} -> ${it.summary}`).join('\n');
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = user && user.username ? `${user.username}-历史记录.txt` : '会话历史记录.txt';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }
  function clearHistory() {
    if (user && user.username) {
      setUserHistories(prev => ({ ...prev, [user.username]: [] }));
    }
    setSessionHistory([]);
  }
  function clearStudyProfile() {
    setStudyProfile({ typeCounts: {}, topicCounts: {}, inaccurateCounts: {} });
    try { localStorage.removeItem('studyProfile'); } catch {}
    showToast('已清空学习档案', 'status-success');
  }
  function fillAnswerExample() {
    const q = '求解二次方程 x^2 - 2x - 3 = 0';
    const d = {
      steps: [
        '标准化为 ax^2+bx+c=0',
        '识别 a、b、c（a=1，b=-2，c=-3）',
        '计算判别式 Δ=b^2-4ac=4-(-12)=16',
        '应用求根公式：x=\\frac{-b\\pm\\sqrt{Δ}}{2a}',
        '化简得到 x=3 或 x=-1',
        '代回原式检验两根均成立'
      ],
      result: 'x=3 或 x=-1',
      trace: '',
      summary: '使用判别式与求根公式，解得 x=3 或 x=-1'
    };
    const aid = Date.now();
    setQuestion(q);
    setAnswer(d);
    setConversation([
      { kind: 'user', text: q },
      { kind: 'assistant', text: '已生成示例答案，请查看步骤与结果' }
    ]);
    setAnswerId(aid);
    addHistoryItem(q, d, '二次方程', aid);
    setStepsCollapsed(false);
    setStatus({ text: '已填充回答例子（对话框内）', cls: 'status-success' });
  }

  return (
    <div className={`app ${settings.theme==='dark' ? 'theme-dark' : ''}`}>
      <div className="nav">
        <button className="nav-btn" onClick={goToHome} disabled={view==='home'}>系统首页</button>
        <button className="nav-btn" onClick={goToQA} disabled={view==='qa'}>用户问答</button>
        <button className="nav-btn" onClick={goToSettings} disabled={view==='settings'}>个性化设置</button>
        <button className="nav-btn" onClick={goToArchive} disabled={view==='archive'}>学习档案</button>
        <button className="nav-btn" onClick={goToHelp} disabled={view==='help'}>使用说明</button>
        <button className="nav-btn" onClick={goToHistory} disabled={view==='history'}>历史记录</button>
        {navStatus.text ? <div className={`nav-status ${navStatus.cls}`}>{navStatus.text}</div> : null}
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, alignItems: 'center' }}>
          <button
            className="nav-img-btn"
            onClick={goToKB}
            style={{ backgroundImage: imgUrl('管理员模式.PNG') }}
            aria-label="管理员入口"
          />
          {user ? (
            <button className="nav-btn" onClick={logout}>退出</button>
          ) : (
            <button className="nav-btn" onClick={goToLogin} disabled={view==='login'}>登录</button>
          )}
        </div>
      </div>
      {toast.visible ? <div className={`toast ${toast.cls}`}>{toast.text}</div> : null}
      {view === 'qa' ? (
        <div className="qa-layout">
          <div className="card section qa-side">
            <div className="qa-side-top">
              <div className="title">历史问答</div>
              <button
                className="btn"
                onClick={() => {
                  setQuestion('');
                  setConversation([]);
                  setAnswer({ steps: [], result: '', trace: '', summary: '' });
                  setStatus({ text: '', cls: '' });
                  setRating('');
                  setFeedbackSubmitted(false);
                  setAnswerId(0);
                }}
              >新建聊天</button>
            </div>
            <div className="qa-list">
              {getHistory().slice().sort((a,b)=>b.time-a.time).slice(0,10).map(item => (
                <div
                  key={item.id}
                  className="qa-item"
                  onClick={() => reAsk(item)}
                  aria-label="复问该问题"
                >
                  {(item.q||'').length>20 ? (item.q||'').slice(0,20)+'…' : (item.q||'')}
                </div>
              ))}
            </div>
          </div>
          <div className="stack">
          <div className="card section">
            <div className="title">提问输入区</div>
          <div className="row">
            <select
              className="select"
              value={type}
              onChange={e => setType(e.target.value)}
              aria-label="题型选择"
            onWheel={(e) => {
              e.preventDefault();
              const opts = kbNames;
              if (!opts.length) return;
              let idx = opts.indexOf(type);
              if (idx < 0) idx = 0;
              const delta = e.deltaY > 0 ? 1 : -1;
              const nextIdx = Math.min(opts.length - 1, Math.max(0, idx + delta));
              const next = opts[nextIdx];
              if (next) setType(next);
            }}
            >
              {kbNames.map(n => (<option value={n} key={`kbname-${n}`}>{n}</option>))}
            </select>
            <button className="btn" onClick={submit} disabled={loading}>
              提交
            </button>
            <button className="btn alt" onClick={fillExample} disabled={loading}>
              示例题
            </button>
            <button className="btn alt" onClick={fillAnswerExample} disabled={loading}>
              回答例子
            </button>
          </div>
          <textarea
            id="question-input"
            className="textarea"
            placeholder="请输入数学问题，如解不等式 3x+1>10"
            value={question}
            onChange={e => setQuestion(e.target.value)}
          />
          <div className="meta">
            <span>字数 {count}</span>
            <span>行 {lines}</span>
          </div>
          <div className="hint" style={{ display: showHint ? 'block' : 'none' }}>
            <div className="hint-title">公式输入辅助（LaTeX 快捷插入）</div>
            <div className="hint-list">
              {suggestions.map(s => (
                <button
                  key={s.label}
                  type="button"
                  className="hint-item"
                  onClick={() => insertAtCursor(s.insert)}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
          <div className={`status ${status.cls}`}>{status.text}</div>
        </div>

          <div className="card section">
            <div className="title">回答展示区</div>
            <div className="row">
              <button
                className="btn"
                onClick={speakAnswer}
                disabled={!(answer.summary||answer.result)}
              >{speaking?'停止朗读':'朗读答案'}</button>
              <button
                className="btn alt"
                onClick={toggleSteps}
                disabled={!answer.steps.length}
              >{stepsCollapsed?'展开步骤':'折叠步骤'}</button>
            </div>
            <div className="conversation">
              {conversation.map((b, i) => (
                <div key={i} className={`bubble ${b.kind}`}>{b.text}</div>
              ))}
            </div>
            <div className="answer">
            {(() => {
              const src = answer.steps;
              const keySet = new Set(keyIndices(src));
              const idxs = stepsCollapsed
                ? (settings.detailMode==='novice'
                    ? Array.from(new Set([...keySet]))
                    : Array.from({length: Math.min(2, src.length)}, (_,i)=>i))
                : Array.from({length: src.length}, (_,i)=>i);
              return idxs.map(i => (
                <div key={i} className={`step ${keySet.has(i)?'key-step':''}`}>
                  <div className="step-number">{String(i + 1)}</div>
                  <FormulaBlock className={`step-content ${settings.formulaStyle==='inline'?'inline-formula':''}`} html={src[i]} />
                  <div className="sep"></div>
                </div>
              ));
            })()}
            {answer.result ? (
              <FormulaBlock className={`result ${settings.formulaStyle==='inline'?'result-inline':''}`} html={answer.result} />
            ) : null}
            </div>
            {(() => {
              const coeffs = parseQuadraticCoeffs(question) || parseQuadraticCoeffs(answer.result || answer.summary || '');
              const wantPlot = /函数图|图像|图形|绘图|作图|plot|graph/i.test(String(question||''));
              return wantPlot ? (
                <div className="section">
                  <div className="title">函数图（y=ax^2+bx+c）</div>
                  <div className="row">
                    <div className="meta">{coeffs ? `a=${coeffs.a}，b=${coeffs.b}，c=${coeffs.c}` : '未解析到系数，使用默认 a=1,b=0,c=0'}</div>
                  </div>
                  <FunctionPlot a={coeffs?coeffs.a:1} b={coeffs?coeffs.b:0} c={coeffs?coeffs.c:0} />
                </div>
              ) : null;
            })()}
            <div className="trace">{answer.trace}</div>
          </div>

          <div className="card section">
            <div className="title">交互反馈区</div>
            <div className="row">
              {status.text==='已填充示例题，可直接提交测试' ? null : <div className={`status ${status.cls}`}>{status.text}</div>}
              <button
                className="btn"
                onClick={submitFeedback}
                disabled={!rating || feedbackSubmitted || !answerId || answerId<=0 || !question || !(answer.summary||'') || !token}
              >提交反馈</button>
            </div>
            <div className="rating">
              <button
                className={`rate-btn ${rating === 'accurate' ? 'active' : ''}`}
                onClick={() => rate('accurate')}
              >👍 准确</button>
              <button
                className={`rate-btn ${rating === 'average' ? 'active' : ''}`}
                onClick={() => rate('average')}
              >🙂 一般</button>
              <button
                className={`rate-btn ${rating === 'inaccurate' ? 'active' : ''}`}
                onClick={() => rate('inaccurate')}
              >👎 不准确</button>
            </div>
            <div className="rating-result">{rating ? `已记录：${rating==='accurate'?'准确':rating==='average'?'一般':'不准确'}${feedbackSubmitted?'（已提交）':''}` : ''}</div>
          </div>
          </div>
        </div>
      ) : view === 'kb' ? (
        <KBManager onBack={goToQA} accounts={accounts} setAccounts={setAccounts} />
      ) : view === 'home' ? (
        <div className="stack home">
          <div className="home-header">
            <div className="home-title">数学问答系统 · 系统首页</div>
            <div className="home-desc">功能导航：用户问答、使用说明、历史记录。</div>
          </div>
          <div className="img-row big">
            <button
              className="img-btn"
              onClick={goToQA}
              style={{ backgroundImage: imgUrl('开始提问.PNG') }}
            />
            <button
              className="img-btn"
              onClick={goToHelp}
              style={{ backgroundImage: imgUrl('使用说明.PNG') }}
            />
            <button
              className="img-btn"
              onClick={goToHistory}
              style={{ backgroundImage: imgUrl('历史记录.PNG') }}
            />
          </div>
        </div>
      ) : view === 'settings' ? (
        <div className="stack">
          <div className="card section">
            <div className="title">个性化设置</div>
            <div className="row">
              <div>解答详略：</div>
              <button className="btn" onClick={()=>setSettings({...settings, detailMode:'novice'})} disabled={settings.detailMode==='novice'}>新手模式</button>
              <button className="btn alt" onClick={()=>setSettings({...settings, detailMode:'advanced'})} disabled={settings.detailMode==='advanced'}>进阶模式</button>
            </div>
            <div className="row">
              <div>公式显示：</div>
              <button className="btn" onClick={()=>setSettings({...settings, formulaStyle:'inline'})} disabled={settings.formulaStyle==='inline'}>行内公式</button>
              <button className="btn alt" onClick={()=>setSettings({...settings, formulaStyle:'block'})} disabled={settings.formulaStyle==='block'}>独立公式</button>
            </div>
            <div className="row">
              <div>主题切换：</div>
              <button className="btn" onClick={()=>setSettings({...settings, theme:'light'})} disabled={settings.theme==='light'}>浅色</button>
              <button className="btn alt" onClick={()=>setSettings({...settings, theme:'dark'})} disabled={settings.theme==='dark'}>深色</button>
            </div>
            <div className="row">
              <button className="btn" onClick={goToQA}>返回问答</button>
            </div>
          </div>
        </div>
      ) : view === 'archive' ? (
        <div className="stack">
          <div className="card section">
            <div className="title">学习档案</div>
            <div className="kb-stats">
              {Object.entries(studyProfile.topicCounts||{}).sort((a,b)=>b[1]-a[1]).map(([t,c])=>(
                <div key={t}>
                  <div className="kb-info">{t}（{c}）</div>
                  <div className="kb-bar"><span style={{width:`${(c/Math.max(1,...Object.values(studyProfile.topicCounts||{})))*100}%`}}></span></div>
                </div>
              ))}
            </div>
            <div className="hint">
              <div className="hint-title">薄弱点分析</div>
              <div className="hint-list">
                {(() => {
                  const arr = Object.entries(studyProfile.topicCounts||{}).sort((a,b)=>b[1]-a[1]);
                  const top = arr[0];
                  const t = top ? top[0] : '';
                  const pct = top ? Math.round((top[1]/Math.max(1, arr.reduce((s, x)=>s+x[1],0)))*100) : 0;
                  const tip = t==='一元二次方程' ? '建议强化配方法与判别式' : t==='不等式' ? '建议巩固不等式性质与乘负数方向变化' : t==='一元一次方程' ? '建议练习移项与合并同类项' : '建议扩展题型，均衡练习';
                  return [`你高频提问${t||'该类型'}（占比 ${pct}%）`, tip];
                })().map((x,i)=>(<span key={i} className="hint-item">{x}</span>))}
              </div>
            </div>
            <div className="row">
              <button className="btn alt" onClick={clearStudyProfile}>清空档案</button>
              <button className="btn" onClick={goToQA}>返回问答</button>
            </div>
          </div>
        </div>
      ) : view === 'help' ? (
        <div className="stack help">
          <div className="card help-section">
            <div className="title">支持的问题类型</div>
            <div>题型来源于本地知识库的 20 个名称。点击题型框后，可用鼠标滚轮上下切换；也可根据输入的数学问题自动识别并切换到对应名称。包含：二次方程、一元一次方程、不等式、勾股定理、导数、积分、三角函数、对数、指数函数、因式分解、平面几何、立体几何、概率、排列组合、向量、矩阵、函数、数列、圆的方程、直线方程。</div>
          </div>
          <div className="card help-section">
            <div className="title">公式输入方法</div>
            <div>支持 LaTeX：如输入 x^2、\\frac&#123;a&#125;/&#123;b&#125;、\\sqrt&#123;x&#125; 等，点击快捷插入按钮可快速填充。</div>
          </div>
          <div className="card help-section">
            <div className="title">个性化设置</div>
            <div>解答详略：新手模式显示关键步骤；进阶模式显示全部步骤。</div>
            <div>公式显示：可切换行内公式或独立公式，便于阅读与排版。</div>
            <div>主题切换：支持浅色与深色主题，适应不同使用环境。</div>
            <div>返回问答：设置完成后可一键返回用户问答继续提问。</div>
          </div>
          <div className="card help-section">
            <div className="title">常见问题</div>
            <div>若解答不准确，可调整题型或补充条件；若网络异常，请稍后重试。管理员模式的知识库为只读展示，显示名称对应的解题步骤与可见链接。用户问答支持“回答例子”，会直接填充示例答案，地位与后端答案一致，可朗读与折叠；提交反馈需要登录且存在有效答案。学习档案支持“清空档案”以归零统计。</div>
          </div>
          <div className="card help-section">
            <div className="title">历史记录</div>
            <div>导出 TXT：点击“导出 TXT”将最近问答导出为文本文件。</div>
            <div>检索与筛选：支持按关键词搜索问题/摘要，按标签筛选记录。</div>
            <div>标签管理：在记录中输入逗号分隔的标签，失焦后自动保存。</div>
            <div>收藏与置顶：可标记收藏或置顶，置顶记录优先显示。</div>
            <div>复问功能：点击“复问”可将该题重新提交生成新答案。</div>
            <div>批量删除：点击右上角红色按钮并确认，可删除全部历史。</div>
          </div>
        </div>
      ) : view === 'history' ? (
        <div className="stack">
          <div className="card section">
            <div className="title-row">
              <div className="title">历史记录区</div>
              <button className="icon-btn danger" onClick={openConfirmDelete} aria-label="删除全部历史">
                <svg viewBox="0 0 24 24" width="20" height="20">
                  <rect x="7" y="9" width="10" height="10" rx="2" fill="currentColor"></rect>
                  <rect x="9" y="3" width="6" height="3" rx="1" fill="currentColor"></rect>
                  <rect x="4" y="6" width="16" height="2" fill="currentColor"></rect>
                </svg>
              </button>
            </div>
            <div className="row">
              <button className="btn" onClick={exportHistory}>导出 TXT</button>
              <input
                className="login-input history-search"
                placeholder="搜索问题或摘要"
                value={historyKeyword}
                onChange={e=>setHistoryKeyword(e.target.value)}
              />
              <input
                className="login-input tag-filter"
                placeholder="筛选标签（如：二次方程）"
                value={historyTagFilter}
                onChange={e=>setHistoryTagFilter(e.target.value)}
              />
              <button
                className={`btn ${historyOnlyStar?'alt':''}`}
                onClick={()=>setHistoryOnlyStar(v=>!v)}
              >收藏</button>
              <button
                className={`btn ${historyOnlyPin?'alt':''}`}
                onClick={()=>setHistoryOnlyPin(v=>!v)}
              >置顶</button>
            </div>
            <div className="history-list">
              {getHistory()
                .slice()
                .sort((a,b)=> (Number(b.pinned||0) - Number(a.pinned||0)) || (b.time-a.time))
                .filter(item => {
                  const kw = historyKeyword.trim();
                  if (!kw) return true;
                  const s = kw.toLowerCase();
                  return (String(item.q||'').toLowerCase().includes(s) || String(item.summary||'').toLowerCase().includes(s));
                })
                .filter(item => {
                  if (historyOnlyStar && !item.star) return false;
                  if (historyOnlyPin && !item.pinned) return false;
                  const tf = historyTagFilter.trim().toLowerCase();
                  if (!tf) return true;
                  const arr = Array.isArray(item.tags) ? item.tags : [];
                  return arr.some(t => String(t).toLowerCase().includes(tf));
                })
                .map(item => (
                <div key={item.id} className="history-item">
                  <div>
                    <div>{item.q}</div>
                    <div className="meta">{new Date(item.time).toLocaleString()}</div>
                  </div>
                  <div className="history-actions">
                    <button className={`btn ${item.star?'alt':''}`} onClick={() => toggleStar(item)}>{item.star?'取消收藏':'收藏'}</button>
                    <button className={`btn ${item.pinned?'alt':''}`} onClick={() => togglePin(item)}>{item.pinned?'取消置顶':'置顶'}</button>
                    <button className="btn" onClick={() => reAsk(item)}>复问</button>
                  </div>
                  <div className="row">
                    <input
                      className="login-input tag-input"
                      placeholder="为该记录添加标签，逗号分隔"
                      defaultValue={(Array.isArray(item.tags)?item.tags:[]).join(',')}
                      onBlur={e=>saveTags(item, e.target.value)}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
          {confirmOpen ? (
            <div className="modal-overlay" onClick={closeConfirmDelete}>
              <div
                className="modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="confirm-title"
                onClick={e=>e.stopPropagation()}
              >
                <div className="modal-title" id="confirm-title">确认删除</div>
                <div className="modal-desc">确定要删除此项吗？此操作不可撤销</div>
                <div className="modal-actions">
                  <button className="btn alt" onClick={closeConfirmDelete}>取消</button>
                  <button className="btn danger" onClick={confirmDelete} autoFocus>确认删除</button>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      ) : view === 'login' ? (
        <div className="page-center">
          <div className="card section">
            <div className="title">{authMode==='login'?'登录':'注册'}</div>
            <div className="login-form">
              <input className="login-input" placeholder="用户名" value={authForm.username} onChange={e=>setAuthForm({...authForm, username: e.target.value.trim()})} />
              <input className="login-input" type="password" placeholder="密码" value={authForm.password} onChange={e=>setAuthForm({...authForm, password: e.target.value})} />
              <div className={`status ${authStatus.cls}`}>{authStatus.text}</div>
              <div className="row">
                <button className="btn" onClick={async () => {
                  const u = authForm.username; const p = authForm.password;
                  if (!u || !p) { setAuthStatus({ text: '请输入用户名与密码', cls: 'status-error' }); return; }
                   if (authMode === 'register') {
                    try {
                      await apiRegister(u, p);
                      setAuthStatus({ text: '', cls: '' });
                      showToast('注册成功，请登录', 'status-success');
                      setAuthMode('login');
                    } catch (e) { setAuthStatus({ text: '', cls: '' }); showToast(String(e.message||e)||'注册失败，请重试', 'status-error'); }
                  } else {
                    try {
                      const r = await apiLogin(u, p);
                      const rawTk =
                        (r && (r.token ||
                               r.accessToken ||
                               r.access_token ||
                               r.jwt ||
                               r.credential ||
                               r.authToken ||
                               r.authorization ||
                               (r.data && (r.data.token || r.data.accessToken || r.data.access_token || r.data.jwt || r.data.credential || r.data.authToken || r.data.authorization)) ||
                               (r.payload && (r.payload.token || r.payload.accessToken || r.payload.access_token || r.payload.jwt || r.payload.credential || r.payload.authToken || r.payload.authorization))
                       )) || '';
                      const tk = rawTk ? String(rawTk).replace(/^Bearer\\s+/i, '') : '';
                      const sid =
                        (r && (r.sessionId ||
                               (r.data && r.data.sessionId) ||
                               (r.payload && r.payload.sessionId)
                        )) || '';
                      setUser({ username: u });
                      setToken(tk);
                      setSessionId(sid || '');
                      try {
                        localStorage.setItem('user', JSON.stringify({ username: u }));
                        if (tk) localStorage.setItem('token', tk); else localStorage.removeItem('token');
                        if (sid) localStorage.setItem('sessionId', sid); else localStorage.removeItem('sessionId');
                      } catch {}
                      setNavStatus({ text: '', cls: '' });
                      setView('qa');
                      setAuthStatus({ text: '', cls: '' });
                    } catch (e) { setAuthStatus({ text: '', cls: '' }); showToast(String(e.message||e)||'登录失败，请重试', 'status-error'); }
                  }
                }}>{authMode==='login'?'登录':'注册'}</button>
                <button className="btn alt" onClick={() => { setAuthMode(authMode==='login'?'register':'login'); setAuthStatus({ text: '', cls: '' }); }}>去{authMode==='login'?'注册':'登录'}</button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default App;
