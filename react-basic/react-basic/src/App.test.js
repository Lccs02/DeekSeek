import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App';

test('renders submit button', () => {
  render(<App />);
  const qaNav = screen.getByText('用户问答');
  userEvent.click(qaNav);
  const btn = screen.getByText('提交');
  expect(btn).toBeInTheDocument();
});

test('type select supports wheel to switch names', async () => {
  const mock = [
    { name: '二次方程' }, { name: '一元一次方程' }, { name: '不等式' }, { name: '勾股定理' },
    { name: '导数' }, { name: '积分' }, { name: '三角函数' }, { name: '对数' },
    { name: '指数函数' }, { name: '因式分解' }, { name: '平面几何' }, { name: '立体几何' },
    { name: '概率' }, { name: '排列组合' }, { name: '向量' }, { name: '矩阵' },
    { name: '函数' }, { name: '数列' }, { name: '圆的方程' }, { name: '直线方程' }
  ];
  const origFetch = global.fetch;
  global.fetch = jest.fn(async (url) => {
    if (String(url).includes('/kb-local')) {
      return { text: async () => JSON.stringify(mock), ok: true, headers: { get: () => null } };
    }
    return { text: async () => '', ok: true, headers: { get: () => null } };
  });
  render(<App />);
  const qaNav = screen.getByText('用户问答');
  userEvent.click(qaNav);
  const textarea = screen.getByPlaceholderText('请输入数学问题，如解不等式 3x+1>10');
  await screen.findByText('二次方程');
  await userEvent.type(textarea, 'x^2');
  const select = await screen.findByLabelText('题型选择');
  expect(select.value).toBe('二次方程');
  fireEvent.wheel(select, { deltaY: 1 });
  expect(select.value).toBe('一元一次方程');
  fireEvent.wheel(select, { deltaY: -1 });
  expect(select.value).toBe('二次方程');
  global.fetch = origFetch;
});

test('auto-detect switches to 三角函数 when input contains sin', async () => {
  const mock = [
    { name: '二次方程' }, { name: '一元一次方程' }, { name: '不等式' }, { name: '勾股定理' },
    { name: '导数' }, { name: '积分' }, { name: '三角函数' }, { name: '对数' },
    { name: '指数函数' }, { name: '因式分解' }, { name: '平面几何' }, { name: '立体几何' },
    { name: '概率' }, { name: '排列组合' }, { name: '向量' }, { name: '矩阵' },
    { name: '函数' }, { name: '数列' }, { name: '圆的方程' }, { name: '直线方程' }
  ];
  const origFetch = global.fetch;
  global.fetch = jest.fn(async (url) => {
    if (String(url).includes('/kb-local')) {
      return { text: async () => JSON.stringify(mock), ok: true, headers: { get: () => null } };
    }
    return { text: async () => '', ok: true, headers: { get: () => null } };
  });
  render(<App />);
  const qaNav = screen.getByText('用户问答');
  userEvent.click(qaNav);
  const textarea = screen.getByPlaceholderText('请输入数学问题，如解不等式 3x+1>10');
  await screen.findByText('三角函数');
  await userEvent.type(textarea, '求 sin 值');
  const select = await screen.findByLabelText('题型选择');
  expect(select.value).toBe('三角函数');
  global.fetch = origFetch;
});


test('KB 管理界面只读显示步骤与可见链接', async () => {
  const mock = [
    { name: '二次方程', sourceUrl: 'https://example.com/qf' },
    { name: '不等式' }
  ];
  const origFetch = global.fetch;
  global.fetch = jest.fn(async (url) => {
    if (String(url).includes('/kb-local')) {
      return { text: async () => JSON.stringify(mock), ok: true, headers: { get: () => null } };
    }
    return { text: async () => '', ok: true, headers: { get: () => null } };
  });
  const origPrompt = window.prompt;
  window.prompt = jest.fn(() => 'admin123');
  render(<App />);
  const btn = screen.getByLabelText('管理员入口');
  userEvent.click(btn);
  await screen.findByText('知识库（只读）');
  await screen.findByText('二次方程');
  const steps = await screen.findAllByText(/第一步/);
  expect(steps.length).toBeGreaterThan(0);
  const link = screen.getByText('https://example.com/qf');
  expect(link).toBeInTheDocument();
  window.prompt = origPrompt;
  global.fetch = origFetch;
});

test('回答例子按钮填充对话框答案', () => {
  render(<App />);
  const qaNav = screen.getByText('用户问答');
  userEvent.click(qaNav);
  const btn = screen.getByText('回答例子');
  userEvent.click(btn);
  const bubbles = screen.getAllByText('求解二次方程 x^2 - 2x - 3 = 0');
  expect(bubbles.length).toBeGreaterThan(0);
  expect(screen.getByText('x=3 或 x=-1')).toBeInTheDocument();
  const speakBtn = screen.getByText('朗读答案');
  expect(speakBtn).not.toHaveAttribute('disabled');
  const toggleBtn = screen.getByText('折叠步骤');
  expect(toggleBtn).not.toHaveAttribute('disabled');
});

test('学习档案清空按钮清除统计', async () => {
  try {
    localStorage.setItem('studyProfile', JSON.stringify({
      typeCounts: { '二次方程': 5 },
      topicCounts: { '一元二次方程': 4 },
      inaccurateCounts: {}
    }));
  } catch {}
  render(<App />);
  const archiveNav = screen.getByText('学习档案');
  userEvent.click(archiveNav);
  await screen.findByText('一元二次方程（4）');
  const clearBtn = screen.getByText('清空档案');
  userEvent.click(clearBtn);
  await waitFor(() => {
    expect(screen.queryByText('一元二次方程（4）')).toBeNull();
  });
});
