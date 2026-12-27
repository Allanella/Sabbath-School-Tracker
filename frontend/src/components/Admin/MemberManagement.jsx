import React, { useState, useEffect, useCallback } from 'react';
import api from '../../services/api';
import classMemberService from '../../services/classMemberService';
import { dedupeMembersByName, duplicateInClassMessage, memberNamesMatch, normalizeMemberName } from '../../utils/memberUtils';
import { Plus, Edit2, Trash2, X, Users, Search, CheckCircle, AlertCircle, UserPlus } from 'lucide-react';

const MemberManagement = () => {
  const [classes, setClasses] = useState([]);
  const [selectedClass, setSelectedClass] = useState('');
  const [members, setMembers] = useState([]);
  const [loadingClasses, setLoadingClasses] = useState(true);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [search, setSearch] = useState('');

  const [showModal, setShowModal] = useState(false);
  const [editingMember, setEditingMember] = useState(null);
  const [memberName, setMemberName] = useState('');
  const [modalClass, setModalClass] = useState('');
  const [saving, setSaving] = useState(false);

  const [toast, setToast] = useState(null);
  const [memberSummary, setMemberSummary] = useState(null);
  const [selectedMemberIds, setSelectedMemberIds] = useState([]);

  const showToast = (type, text) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 3500);
  };

  const loadClasses = useCallback(async () => {
    try {
      setLoadingClasses(true);
      const quarterId = localStorage.getItem('selectedQuarterId') || '';
      const url = quarterId ? `/classes?quarter_id=${quarterId}` : '/classes';
      const res = await api.get(url);
      const raw = res.data;
      let list = [];
      if (Array.isArray(raw)) list = raw;
      else if (Array.isArray(raw?.data)) list = raw.data;
      setClasses(list);
      if (list.length > 0 && !selectedClass) {
        setSelectedClass(list[0].id);
        setModalClass(list[0].id);
      }
    } catch (err) {
      showToast('error', 'Failed to load classes');
    } finally {
      setLoadingClasses(false);
    }
  }, [selectedClass]);

  const loadMemberSummary = useCallback(async (quarterId) => {
    if (!quarterId) {
      setMemberSummary(null);
      return;
    }
    try {
      const response = await classMemberService.getQuarterSummary(quarterId);
      setMemberSummary(response?.data ?? null);
    } catch {
      setMemberSummary(null);
    }
  }, []);

  const loadMembers = useCallback(async (classId) => {
    if (!classId) return;
    try {
      setLoadingMembers(true);
      const response = await classMemberService.getByClass(classId);
      const raw = Array.isArray(response) ? response : response?.data || [];
      setMembers(dedupeMembersByName(raw));
    } catch (err) {
      showToast('error', 'Failed to load members');
      setMembers([]);
    } finally {
      setLoadingMembers(false);
    }
  }, []);

  useEffect(() => {
    loadClasses();
    const quarterId = localStorage.getItem('selectedQuarterId') || '';
    loadMemberSummary(quarterId);
  }, []);
  useEffect(() => {
    if (selectedClass) loadMembers(selectedClass);
    setSelectedMemberIds([]);
  }, [selectedClass]);

  const refreshMemberSummary = () => {
    const quarterId = localStorage.getItem('selectedQuarterId') || '';
    loadMemberSummary(quarterId);
  };

  const openAddModal = () => {
    setEditingMember(null);
    setMemberName('');
    setModalClass(selectedClass || (classes[0]?.id ?? ''));
    setShowModal(true);
  };

  const openEditModal = (member) => {
    setEditingMember(member);
    setMemberName(member.member_name);
    setModalClass(member.class_id || selectedClass);
    setShowModal(true);
  };

  const closeModal = () => {
    setShowModal(false);
    setEditingMember(null);
    setMemberName('');
  };

  const handleSave = async () => {
    if (!memberName.trim()) {
      showToast('error', 'Please enter a member name.');
      return;
    }
    if (!modalClass) {
      showToast('error', 'Please select a class.');
      return;
    }
    if (saving) return;

    const name = normalizeMemberName(memberName);
    const targetClassId = modalClass;
    const isEdit = !!editingMember;
    const editingId = editingMember?.id;

    const quarterId = localStorage.getItem('selectedQuarterId') || '';
    if (quarterId) {
      try {
        const checkResponse = await classMemberService.checkNameInQuarter(
          quarterId,
          name,
          targetClassId,
          isEdit ? editingId : ''
        );
        const check = checkResponse?.blocked !== undefined ? checkResponse : checkResponse?.data;
        if (check?.blocked) {
          showToast('error', check.message || 'This member name is already used in this quarter.');
          return;
        }
      } catch {
        // Server check unavailable — create endpoint still validates
      }
    } else if (!isEdit && String(targetClassId) === String(selectedClass)) {
      const existingMember = members.find((member) => memberNamesMatch(member.member_name, name));
      if (existingMember) {
        showToast('error', duplicateInClassMessage(existingMember.member_name, name));
        return;
      }
    }

    // Instant feedback: close modal and update list before the network round-trip finishes
    setSaving(true);
    closeModal();

    const tempId = `temp-${Date.now()}`;
    if (isEdit) {
      setMembers((prev) =>
        prev.map((m) => (m.id === editingId ? { ...m, member_name: name } : m))
      );
    } else if (String(targetClassId) === String(selectedClass)) {
      setMembers((prev) =>
        [...prev, { id: tempId, member_name: name, class_id: targetClassId, is_active: true }]
          .sort((a, b) => (a.member_name || '').localeCompare(b.member_name || ''))
      );
    }

    try {
      if (isEdit) {
        await classMemberService.update(editingId, { member_name: name });
        showToast('success', '✅ Member updated successfully!');
      } else {
        const created = await classMemberService.create({
          class_id: targetClassId,
          member_name: name,
        });
        const saved = created?.data || created;
        if (String(targetClassId) === String(selectedClass) && saved?.id) {
          setMembers((prev) =>
            prev
              .map((m) => (m.id === tempId ? { ...saved, is_active: true } : m))
              .sort((a, b) => (a.member_name || '').localeCompare(b.member_name || ''))
          );
        } else if (String(targetClassId) !== String(selectedClass)) {
          setSelectedClass(targetClassId);
        }
        showToast('success', '✅ Member added successfully!');
      }
      refreshMemberSummary();
    } catch (err) {
      if (isEdit) {
        loadMembers(selectedClass);
      } else {
        setMembers((prev) => prev.filter((m) => m.id !== tempId));
      }
      const msg = err.response?.data?.message || err.message || 'Failed to save member';
      showToast('error', `❌ ${msg}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (member) => {
    if (!window.confirm(`Remove "${member.member_name}" from this class?`)) return;
    const previous = members;
    setMembers((prev) => prev.filter((m) => m.id !== member.id));
    try {
      await classMemberService.delete(member.id);
      showToast('success', '✅ Member removed successfully!');
      refreshMemberSummary();
    } catch (err) {
      setMembers(previous);
      const msg = err.response?.data?.message || err.message || 'Failed to remove member';
      showToast('error', `❌ ${msg}`);
    }
  };

  const toggleMemberSelection = (memberId) => {
    setSelectedMemberIds((prev) => (
      prev.includes(memberId)
        ? prev.filter((id) => id !== memberId)
        : [...prev, memberId]
    ));
  };

  const filtered = members.filter(m =>
    m.member_name?.toLowerCase().includes(search.toLowerCase())
  );

  const allFilteredSelected = filtered.length > 0
    && filtered.every((member) => selectedMemberIds.includes(member.id));

  const toggleSelectAllFiltered = () => {
    if (allFilteredSelected) {
      const filteredIds = new Set(filtered.map((m) => m.id));
      setSelectedMemberIds((prev) => prev.filter((id) => !filteredIds.has(id)));
      return;
    }
    const merged = new Set([...selectedMemberIds, ...filtered.map((m) => m.id)]);
    setSelectedMemberIds([...merged]);
  };

  const handleDeleteSelectedMembers = async () => {
    if (!selectedMemberIds.length) return;
    if (!window.confirm(`Remove ${selectedMemberIds.length} selected member(s) from ${selectedClassName}? Payment history will be kept.`)) {
      return;
    }

    const previous = members;
    const removeCount = selectedMemberIds.length;
    const idsToRemove = new Set(selectedMemberIds);
    setMembers((prev) => prev.filter((m) => !idsToRemove.has(m.id)));

    try {
      await classMemberService.deleteMany(selectedMemberIds);
      setSelectedMemberIds([]);
      showToast('success', `✅ Removed ${removeCount} member(s).`);
      refreshMemberSummary();
    } catch (err) {
      setMembers(previous);
      const msg = err.response?.data?.message || err.message || 'Failed to remove selected members';
      showToast('error', `❌ ${msg}`);
    }
  };

  const handleDeleteAllMembers = async () => {
    if (!selectedClass || members.length === 0) return;
    if (!window.confirm(`Remove all ${members.length} member(s) from ${selectedClassName}? Payment history will be kept.`)) return;

    const previous = members;
    setMembers([]);
    try {
      const result = await classMemberService.deleteAllByClass(selectedClass);
      const msg = result?.message || `Removed ${result?.removedCount ?? previous.length} member(s).`;
      showToast('success', `✅ ${msg}`);
      setSelectedMemberIds([]);
      refreshMemberSummary();
    } catch (err) {
      setMembers(previous);
      const msg = err.response?.data?.message || err.message || 'Failed to remove all members';
      showToast('error', `❌ ${msg}`);
    }
  };

  const countForClass = (classId) =>
    memberSummary?.classes?.find((row) => String(row.class_id) === String(classId))?.member_count;

  const selectedClassName = classes.find(c => String(c.id) === String(selectedClass))?.class_name || '';

  return (
    <div className="max-w-4xl mx-auto p-6 space-y-6">

      {/* Toast */}
      {toast && (
        <div className={`fixed top-6 right-6 z-50 px-5 py-4 rounded-xl shadow-2xl flex items-center space-x-3 text-white text-sm font-semibold transition-all ${toast.type === 'success' ? 'bg-emerald-600' : 'bg-rose-600'}`}>
          {toast.type === 'success' ? <CheckCircle className="h-5 w-5" /> : <AlertCircle className="h-5 w-5" />}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 pb-4 border-b border-gray-200">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Member Management</h1>
          <p className="text-sm text-slate-500 mt-0.5">Add, edit or remove members from any class.</p>
        </div>
        <button
          onClick={openAddModal}
          className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm rounded-xl flex items-center space-x-2 shadow-lg shadow-indigo-100 transition"
        >
          <UserPlus className="h-4 w-4" />
          <span>Add Member</span>
        </button>
      </div>

      {memberSummary && (
        <div className="bg-indigo-50 border border-indigo-100 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className="text-3xl font-extrabold text-indigo-900">{memberSummary.totalMembers ?? 0}</span>
            <span className="text-sm font-medium text-indigo-800">
              members in total across {memberSummary.classCount ?? 0} class{(memberSummary.classCount ?? 0) !== 1 ? 'es' : ''}
            </span>
          </div>
          {(memberSummary.classes || []).length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {memberSummary.classes.map((row) => (
                <button
                  key={row.class_id}
                  type="button"
                  onClick={() => setSelectedClass(String(row.class_id))}
                  className={`flex justify-between items-center text-sm rounded-lg px-3 py-2 border text-left transition ${
                    String(selectedClass) === String(row.class_id)
                      ? 'bg-white border-indigo-400 ring-1 ring-indigo-200'
                      : 'bg-white/80 border-indigo-100 hover:border-indigo-300'
                  }`}
                >
                  <span className="font-medium text-slate-800 truncate pr-2">{row.class_name}</span>
                  <span className="text-slate-600 font-semibold tabular-nums">{row.member_count}</span>
                </button>
              ))}
            </div>
          )}
          <p className="text-xs text-indigo-700">
            Each person is counted once per quarter. John Doe and Doe John are treated as the same member (word order and capitals do not matter).
          </p>
        </div>
      )}

      {/* Class selector + search */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="flex-1">
          <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">Class</label>
          {loadingClasses ? (
            <div className="h-11 bg-slate-100 rounded-xl animate-pulse" />
          ) : (
            <select
              value={selectedClass}
              onChange={e => setSelectedClass(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-slate-800 font-medium focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
            >
              {classes.map(c => {
                const count = countForClass(c.id);
                const label = count != null
                  ? `${c.class_name || c.name} (${count})`
                  : (c.class_name || c.name);
                return (
                  <option key={c.id} value={c.id}>{label}</option>
                );
              })}
            </select>
          )}
        </div>
        <div className="flex-1">
          <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">Search</label>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search members..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-4 py-2.5 text-slate-800 font-medium focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
            />
          </div>
        </div>
      </div>

      {/* Members list */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50 gap-3">
          <div className="flex items-center space-x-2">
            <Users className="h-5 w-5 text-indigo-500" />
            <span className="font-bold text-slate-800">{selectedClassName}</span>
            <span className="text-xs text-slate-400 font-medium">({filtered.length} member{filtered.length !== 1 ? 's' : ''})</span>
          </div>
          {members.length > 0 && !loadingMembers && (
            <div className="flex flex-wrap items-center gap-2">
              {selectedMemberIds.length > 0 && (
                <button
                  type="button"
                  onClick={handleDeleteSelectedMembers}
                  className="text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 px-3 py-1.5 rounded-lg flex items-center space-x-1 transition"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Remove selected ({selectedMemberIds.length})</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleDeleteAllMembers}
                className="text-xs font-semibold text-rose-600 hover:text-rose-800 hover:bg-rose-50 px-3 py-1.5 rounded-lg flex items-center space-x-1 transition"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Remove all</span>
              </button>
            </div>
          )}
        </div>

        {filtered.length > 0 && !loadingMembers && (
          <div className="px-6 py-2 border-b border-slate-100 bg-white flex items-center gap-3 text-xs text-slate-500">
            <input
              type="checkbox"
              checked={allFilteredSelected}
              onChange={toggleSelectAllFiltered}
              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span>Select all shown ({filtered.length})</span>
          </div>
        )}

        {loadingMembers ? (
          <div className="p-8 text-center text-slate-400 text-sm">Loading members...</div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center">
            <Users className="h-10 w-10 text-slate-200 mx-auto mb-3" />
            <p className="text-sm text-slate-400 font-medium">
              {search ? 'No members match your search.' : 'No members in this class yet. Click "Add Member" to get started.'}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {filtered.map((member, idx) => (
              <li
                key={member.id}
                className={`flex items-center justify-between px-6 py-3.5 hover:bg-slate-50 group transition ${
                  selectedMemberIds.includes(member.id) ? 'bg-rose-50/50' : ''
                }`}
              >
                <div className="flex items-center space-x-3 min-w-0">
                  <input
                    type="checkbox"
                    checked={selectedMemberIds.includes(member.id)}
                    onChange={() => toggleMemberSelection(member.id)}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 flex-shrink-0"
                    aria-label={`Select ${member.member_name}`}
                  />
                  <span className="text-xs font-bold text-slate-300 w-6 text-right flex-shrink-0">{idx + 1}</span>
                  <span className="font-semibold text-slate-800 text-sm truncate">{member.member_name}</span>
                </div>
                <div className="flex space-x-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button
                    onClick={() => openEditModal(member)}
                    className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition"
                    title="Edit name"
                  >
                    <Edit2 className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => handleDelete(member)}
                    className="p-2 text-rose-600 hover:bg-rose-50 rounded-lg transition"
                    title="Remove member"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Add / Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 border border-slate-100 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <h3 className="text-lg font-bold text-slate-900">
                {editingMember ? 'Edit Member' : 'Add New Member'}
              </h3>
              <button onClick={closeModal} className="p-1 text-slate-400 hover:text-slate-600 rounded-lg">
                <X className="h-5 w-5" />
              </button>
            </div>

            {!editingMember && (
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Class
                </label>
                <select
                  value={modalClass}
                  onChange={e => setModalClass(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-4 py-3 text-slate-800 font-medium focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
                >
                  {classes.map(c => (
                    <option key={c.id} value={c.id}>{c.class_name || c.name}</option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                Member Name
              </label>
              <input
                type="text"
                value={memberName}
                onChange={e => setMemberName(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleSave()}
                placeholder="Enter full name"
                autoFocus
                className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-4 py-3 text-slate-800 font-medium focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
              />
              <p className="text-xs text-slate-400 mt-1.5">
                Each member can appear only once in a class, and only once across classes in the same quarter.
              </p>
            </div>

            <div className="flex justify-end space-x-3 pt-1">
              <button
                onClick={closeModal}
                className="px-4 py-2.5 text-slate-600 hover:bg-slate-100 font-semibold text-sm rounded-xl transition"
              >
                Cancel
              </button>
              <button
                onClick={handleSave}
                disabled={saving}
                className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm rounded-xl transition shadow-lg shadow-indigo-100 disabled:opacity-50 flex items-center space-x-2"
              >
                <Plus className="h-4 w-4" />
                <span>{saving ? 'Saving...' : editingMember ? 'Save Changes' : 'Add Member'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default MemberManagement;