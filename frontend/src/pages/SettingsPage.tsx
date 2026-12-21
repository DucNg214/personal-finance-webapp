import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { categoriesApi, usersApi } from '../api/services';
import { useAuth } from '../context/authContextStore';
import { useToast } from '../context/toastContextStore';
import type { CategoryTreeNode, TransactionType } from '../types';
import { extractErrorMessage, flattenCategories } from '../utils/format';

function collectDescendantIds(
  nodes: CategoryTreeNode[],
  targetId: number,
): Set<number> {
  const result = new Set<number>();
  const walk = (list: CategoryTreeNode[], inside: boolean) => {
    for (const node of list) {
      const matched = inside || node.id === targetId;
      if (matched) result.add(node.id);
      if (node.children.length > 0) walk(node.children, matched);
    }
  };
  walk(nodes, false);
  return result;
}

export default function SettingsPage() {
  const { user, logout, refreshUser } = useAuth();
  const { showToast } = useToast();

  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [defaultCurrency, setDefaultCurrency] = useState(
    user?.currency ?? 'VND',
  );
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const [tree, setTree] = useState<CategoryTreeNode[]>([]);
  const [revision, setRevision] = useState(0);
  const [editId, setEditId] = useState(0);
  const [catName, setCatName] = useState('');
  const [catType, setCatType] = useState<TransactionType>('EXPENSE');
  const [parentId, setParentId] = useState('');

  useEffect(() => {
    let active = true;
    categoriesApi
      .list()
      .then((res) => {
        if (active) setTree(res);
      })
      .catch((err) => {
        if (active) {
          showToast('error', 'Tải danh mục thất bại', extractErrorMessage(err));
        }
      });
    return () => {
      active = false;
    };
  }, [revision, showToast]);

  const items = useMemo(() => flattenCategories(tree), [tree]);
  const personalCategories = useMemo(() => {
    const walk = (list: CategoryTreeNode[]): CategoryTreeNode[] =>
      list.flatMap((n) => [...(n.isSystem ? [] : [n]), ...walk(n.children)]);
    return walk(tree);
  }, [tree]);

  const blockedParentIds = useMemo(
    () => (editId ? collectDescendantIds(tree, editId) : new Set<number>()),
    [tree, editId],
  );

  const pickCategory = (id: number) => {
    const found = personalCategories.find((v) => v.id === id);
    setEditId(id);
    setCatName(found?.name ?? '');
    setCatType(found?.type ?? 'EXPENSE');
    setParentId(found?.parentId ? String(found.parentId) : '');
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await usersApi.updateProfile({
        fullName,
        currency: defaultCurrency,
      });
      await refreshUser();
      showToast('success', 'Đã lưu hồ sơ');
    } catch (err) {
      showToast('error', 'Chưa lưu được', extractErrorMessage(err));
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await usersApi.changePassword({ currentPassword, newPassword });
      showToast('success', 'Đã đổi mật khẩu, vui lòng đăng nhập lại');
      await logout();
    } catch (err) {
      showToast('error', 'Đổi mật khẩu thất bại', extractErrorMessage(err));
    }
  };

  const handleSaveCategory = async (e: FormEvent) => {
    e.preventDefault();
    try {
      if (editId) {
        await categoriesApi.update(editId, {
          name: catName,
          parentId: parentId ? Number(parentId) : null,
        });
      } else {
        await categoriesApi.create({
          name: catName,
          type: catType,
          parentId: parentId ? Number(parentId) : undefined,
        });
      }
      pickCategory(0);
      setRevision((v) => v + 1);
      showToast('success', 'Đã lưu danh mục');
    } catch (err) {
      showToast('error', 'Chưa lưu được', extractErrorMessage(err));
    }
  };

  const handleHideCategory = async () => {
    if (!editId || !window.confirm('Ẩn danh mục này? Lịch sử chi tiêu vẫn được giữ nguyên.')) {
      return;
    }
    try {
      await categoriesApi.remove(editId);
      pickCategory(0);
      setRevision((v) => v + 1);
      showToast('success', 'Đã ẩn danh mục');
    } catch (err) {
      showToast('error', 'Ẩn danh mục thất bại', extractErrorMessage(err));
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Tài khoản và danh mục
        </h1>
        <p className="text-sm text-slate-500">
          Quản lý hồ sơ cá nhân, bảo mật đăng nhập và cây danh mục riêng
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <form
          className="finance-form panel space-y-3"
          onSubmit={handleSaveProfile}
        >
          <h2 className="text-base font-bold text-slate-900">Hồ sơ cá nhân</h2>
          <label>
            Họ tên
            <input
              name="name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
          </label>
          <label>
            Đồng báo cáo mặc định
            <select
              name="currency"
              value={defaultCurrency}
              onChange={(e) => setDefaultCurrency(e.target.value)}
            >
              {['VND', 'USD', 'EUR'].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <button type="submit">Lưu hồ sơ</button>
        </form>

        <form
          className="finance-form panel space-y-3"
          onSubmit={handleChangePassword}
        >
          <h2 className="text-base font-bold text-slate-900">Đổi mật khẩu</h2>
          <label>
            Mật khẩu hiện tại
            <input
              name="current"
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
            />
          </label>
          <label>
            Mật khẩu mới (ít nhất 12 ký tự)
            <input
              name="next"
              type="password"
              minLength={12}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
            />
          </label>
          <button type="submit">Đổi mật khẩu</button>
        </form>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <form
          className="finance-form panel space-y-3"
          onSubmit={handleSaveCategory}
        >
          <h2 className="text-base font-bold text-slate-900">
            Danh mục cá nhân
          </h2>
          <label>
            Chọn danh mục
            <select
              value={editId}
              onChange={(e) => pickCategory(Number(e.target.value))}
            >
              <option value={0}>Tạo mới</option>
              {personalCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Tên
            <input
              required
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
            />
          </label>
          <label>
            Loại
            <select
              disabled={!!editId}
              value={catType}
              onChange={(e) => {
                setCatType(e.target.value as TransactionType);
                setParentId('');
              }}
            >
              <option value="EXPENSE">Chi</option>
              <option value="INCOME">Thu</option>
            </select>
          </label>
          <label>
            Danh mục cha
            <select
              value={parentId}
              onChange={(e) => setParentId(e.target.value)}
            >
              <option value="">Cấp cao nhất</option>
              {items
                .filter((c) => !blockedParentIds.has(c.id) && c.type === catType)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
            </select>
          </label>
          <div className="flex flex-wrap gap-2 pt-1">
            <button type="submit">Lưu danh mục</button>
            {editId > 0 && (
              <button
                type="button"
                onClick={() => void handleHideCategory()}
                className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-sm font-medium text-rose-700 hover:bg-rose-100"
              >
                Ẩn danh mục
              </button>
            )}
          </div>
        </form>

        <div className="panel space-y-3">
          <h2 className="text-base font-bold text-slate-900">
            Cây danh mục hiện có
          </h2>
          {items.length === 0 ? (
            <p className="text-sm text-slate-400">Chưa có danh mục.</p>
          ) : (
            <ul className="max-h-72 space-y-1.5 overflow-auto text-sm text-slate-700">
              {items.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-1.5"
                >
                  <span>{item.label}</span>
                  <span className="rounded bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                    {item.type === 'INCOME' ? 'Thu' : 'Chi'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
