import React, { useState, useEffect, useRef } from 'react';
import classService from '../../services/classService';
import classMemberService from '../../services/classMemberService';
import quarterService from '../../services/quarterService';
import { dedupeMembersByName, duplicateInClassMessage, memberNamesMatch, normalizeMemberName } from '../../utils/memberUtils';
import { Plus, Trash2, Edit2, Users, Save, X, AlertCircle, CheckCircle } from 'lucide-react';

const ClassManagement = () => {
  const [quarters, setQuarters] = useState([]);
  const [classes, setClasses] = useState([]);
  const [classMembers, setClassMembers] = useState([]);
  const [selectedClassForMembers, setSelectedClassForMembers] = useState('');
  const [newMemberName, setNewMemberName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [memberSummary, setMemberSummary] = useState(null);
  const [selectedMemberIds, setSelectedMemberIds] = useState([]);

  // Form states
  const [showForm, setShowForm] = useState(false);
  const [editingClass, setEditingClass] = useState(null);
  const [formData, setFormData] = useState({
    class_name: '',
    teacher_name: '',
    secretary_name: '',
    quarter_id: ''
  });

  const timerRef = useRef(null);

  const showSuccessMessage = (message) => {
    setSuccess(message);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setSuccess(''), 4000);
  };

  const loadMemberSummary = async () => {
    const quarterId = localStorage.getItem('selectedQuarterId') || '';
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
  };

  useEffect(() => {
    loadQuarters();
    loadClasses();
    loadMemberSummary();

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const loadQuarters = async () => {
    try {
      const response = await quarterService.getAll();
      setQuarters(response.data?.data || response.data || []);
    } catch (err) {
      console.error('Failed to load quarters:', err);
      setError('Failed to load quarters');
    }
  };

  const loadClasses = async () => {
    setLoading(true);
    try {
      const response = await classService.getAll();
      setClasses(response.data?.data || response.data || []);
      setError('');
    } catch (err) {
      console.error('Failed to load classes:', err);
      setError('Failed to load classes');
    } finally {
      setLoading(false);
    }
  };

  const loadClassMembers = async (classId) => {
    if (!classId) return;
    setLoading(true);
    try {
      const response = await classMemberService.getByClass(classId);
      const list = Array.isArray(response) ? response : (response?.data || []);
      setClassMembers(dedupeMembersByName(list));
      setError('');
    } catch (err) {
      console.error('Failed to load class members:', err);
      setError('Failed to load class members');
      setClassMembers([]);
    } finally {
      setLoading(false);
    }
  };

  const handleToggleForm = () => {
    if (showForm) {
      resetForm();
    } else {
      setShowForm(true);
    }
  };

  const resetForm = () => {
    setFormData({
      class_name: '',
      teacher_name: '',
      secretary_name: '',
      quarter_id: ''
    });
    setEditingClass(null);
    setShowForm(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setSuccess('');

    try {
      if (editingClass) {
        await classService.update(editingClass.id, formData);
        showSuccessMessage('Class updated successfully!');
      } else {
        await classService.create(formData);
        showSuccessMessage('Class created successfully!');
      }

      await loadClasses();
      resetForm();
    } catch (err) {
      console.error('Error saving class:', err);
      const errorMessage = err.response?.data?.message || err.response?.data?.error || 'Failed to save class';
      setError(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  const handleEdit = (classItem) => {
    setEditingClass(classItem);
    setFormData({
      class_name: classItem.class_name || '',
      teacher_name: classItem.teacher_name || '',
      secretary_name: classItem.secretary_name || '',
      quarter_id: classItem.quarter_id || ''
    });
    setShowForm(true);
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this class?')) return;

    setLoading(true);
    setError('');
    setSuccess('');

    try {
      await classService.delete(id);
      showSuccessMessage('Class deleted successfully!');
      await loadClasses();
      if (selectedClassForMembers === id) {
        setSelectedClassForMembers('');
        setClassMembers([]);
      }
    } catch (err) {
      console.error('Error deleting class:', err);
      const errorMessage = err.response?.data?.message || err.response?.data?.error || 'Failed to delete class';
      setError(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  const handleAddMember = async () => {
    if (!newMemberName.trim()) {
      setError('Please enter a member name');
      return;
    }

    if (!selectedClassForMembers) {
      setError('Please select a class first');
      return;
    }

    setError('');
    setSuccess('');
    setLoading(true);

    try {
      const memberName = normalizeMemberName(newMemberName);
      const quarterId = localStorage.getItem('selectedQuarterId') || '';
      if (quarterId) {
        const checkResponse = await classMemberService.checkNameInQuarter(
          quarterId,
          memberName,
          selectedClassForMembers
        );
        const check = checkResponse?.blocked !== undefined ? checkResponse : checkResponse?.data;
        if (check?.blocked) {
          setError(check.message || 'This member is already in another class.');
          setLoading(false);
          return;
        }
      } else {
        const existingMember = classMembers.find((member) => memberNamesMatch(member.member_name, memberName));
        if (existingMember) {
          setError(duplicateInClassMessage(existingMember.member_name, memberName));
          setLoading(false);
          return;
        }
      }
      await classMemberService.create({
        class_id: selectedClassForMembers,
        member_name: memberName
      });

      setNewMemberName('');
      await loadClassMembers(selectedClassForMembers);
      await loadMemberSummary();
      showSuccessMessage(`✓ "${memberName}" has been added successfully!`);
    } catch (err) {
      console.error('Error adding member:', err);
      let errorMessage = 'Failed to add member. Please try again.';

      if (err.response) {
        if (typeof err.response.data === 'string') {
          errorMessage = err.response.data;
        } else if (err.response.data?.message) {
          errorMessage = err.response.data.message;
        } else if (err.response.data?.error) {
          errorMessage = err.response.data.error;
        } else if (err.response.status === 409) {
          errorMessage = 'This member already exists in the system.';
        }
      } else if (err.request) {
        errorMessage = 'Cannot connect to server. Please check your connection.';
      }

      setError(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteMember = async (memberId) => {
    if (!window.confirm('Are you sure you want to remove this member from the class?')) return;

    setLoading(true);
    setError('');
    setSuccess('');

    try {
      await classMemberService.delete(memberId);
      showSuccessMessage('✓ Member removed successfully!');
      await loadClassMembers(selectedClassForMembers);
      await loadMemberSummary();
    } catch (err) {
      console.error('Error removing member:', err);
      const errorMessage = err.response?.data?.message || err.response?.data?.error || 'Failed to remove member.';
      setError(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteAllMembers = async () => {
    if (!selectedClassForMembers || classMembers.length === 0) return;

    const className = classes.find((cls) => String(cls.id) === String(selectedClassForMembers))?.class_name || 'this class';
    if (!window.confirm(`Remove all ${classMembers.length} member(s) from ${className}? Payment history will be kept.`)) return;

    setLoading(true);
    setError('');
    setSuccess('');

    try {
      const result = await classMemberService.deleteAllByClass(selectedClassForMembers);
      const msg = result?.message || `Removed ${result?.removedCount ?? classMembers.length} member(s).`;
      setSelectedMemberIds([]);
      showSuccessMessage(`✓ ${msg}`);
      await loadClassMembers(selectedClassForMembers);
      await loadMemberSummary();
    } catch (err) {
      console.error('Error removing all members:', err);
      const errorMessage = err.response?.data?.message || err.response?.data?.error || 'Failed to remove all members.';
      setError(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  const handleClassSelectForMembers = (classId) => {
    setSelectedClassForMembers(classId);
    setSelectedMemberIds([]);
    setError('');
    setSuccess('');
    if (classId) {
      loadClassMembers(classId);
    } else {
      setClassMembers([]);
    }
  };

  const toggleMemberSelection = (memberId) => {
    setSelectedMemberIds((prev) => (
      prev.includes(memberId)
        ? prev.filter((id) => id !== memberId)
        : [...prev, memberId]
    ));
  };

  const allMembersSelected = classMembers.length > 0
    && classMembers.every((member) => selectedMemberIds.includes(member.id));

  const toggleSelectAllMembers = () => {
    if (allMembersSelected) {
      setSelectedMemberIds([]);
      return;
    }
    setSelectedMemberIds(classMembers.map((member) => member.id));
  };

  const handleDeleteSelectedMembers = async () => {
    if (!selectedMemberIds.length) return;
    const className = classes.find((cls) => String(cls.id) === String(selectedClassForMembers))?.class_name || 'this class';
    if (!window.confirm(`Remove ${selectedMemberIds.length} selected member(s) from ${className}? Payment history will be kept.`)) {
      return;
    }

    setLoading(true);
    setError('');
    setSuccess('');

    const removeCount = selectedMemberIds.length;
    try {
      await classMemberService.deleteMany(selectedMemberIds);
      setSelectedMemberIds([]);
      showSuccessMessage(`✓ Removed ${removeCount} member(s).`);
      await loadClassMembers(selectedClassForMembers);
      await loadMemberSummary();
    } catch (err) {
      console.error('Error removing selected members:', err);
      const errorMessage = err.response?.data?.message || err.response?.data?.error || 'Failed to remove selected members.';
      setError(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Class Management</h1>
          <p className="text-gray-600 mt-1">Manage Sabbath School classes and members</p>
        </div>
        <button
          onClick={handleToggleForm}
          className="btn-primary flex items-center space-x-2"
        >
          {showForm ? <X className="h-5 w-5" /> : <Plus className="h-5 w-5" />}
          <span>{showForm ? 'Cancel' : 'Add Class'}</span>
        </button>
      </div>

      {memberSummary && (
        <div className="bg-indigo-50 border border-indigo-100 rounded-lg p-4 flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="text-lg font-bold text-indigo-900">{memberSummary.totalMembers ?? 0}</span>
          <span className="text-sm text-indigo-800">
            members in total across {memberSummary.classCount ?? 0} classes (unique name per class)
          </span>
        </div>
      )}

      {/* Error Message */}
      {error && (
        <div className="bg-red-50 border-l-4 border-red-500 p-4 rounded-lg">
          <div className="flex items-start">
            <AlertCircle className="h-5 w-5 text-red-500 mr-3 flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-medium text-red-800">Error</p>
              <p className="text-sm text-red-700 mt-1">{error}</p>
            </div>
          </div>
        </div>
      )}

      {/* Success Message */}
      {success && (
        <div className="bg-green-50 border-l-4 border-green-500 p-4 rounded-lg">
          <div className="flex items-start">
            <CheckCircle className="h-5 w-5 text-green-500 mr-3 flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-medium text-green-800">Success</p>
              <p className="text-sm text-green-700 mt-1">{success}</p>
            </div>
          </div>
        </div>
      )}

      {/* Class Form */}
      {showForm && (
        <div className="card">
          <h2 className="text-xl font-semibold mb-6">
            {editingClass ? 'Edit Class' : 'Add New Class'}
          </h2>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="label">Class Name *</label>
                <input
                  type="text"
                  required
                  className="input"
                  value={formData.class_name}
                  onChange={(e) => setFormData({ ...formData, class_name: e.target.value })}
                  placeholder="e.g., Bible Class 3"
                />
              </div>

              <div>
                <label className="label">Quarter *</label>
                <select
                  required
                  className="input"
                  value={formData.quarter_id}
                  onChange={(e) => setFormData({ ...formData, quarter_id: e.target.value })}
                >
                  <option value="">Select Quarter</option>
                  {quarters.map((quarter) => (
                    <option key={quarter.id} value={quarter.id}>
                      {quarter.name} {quarter.year} {quarter.is_active ? '(Active)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="label">Teacher Name *</label>
                <input
                  type="text"
                  required
                  className="input"
                  value={formData.teacher_name}
                  onChange={(e) => setFormData({ ...formData, teacher_name: e.target.value })}
                  placeholder="Teacher's full name"
                />
              </div>

              <div>
                <label className="label">Secretary Name *</label>
                <input
                  type="text"
                  required
                  className="input"
                  value={formData.secretary_name}
                  onChange={(e) => setFormData({ ...formData, secretary_name: e.target.value })}
                  placeholder="Secretary's full name"
                />
              </div>
            </div>

            <div className="flex space-x-3 pt-4">
              <button
                type="submit"
                disabled={loading}
                className="btn-primary flex items-center space-x-2"
              >
                <Save className="h-5 w-5" />
                <span>{editingClass ? 'Update Class' : 'Create Class'}</span>
              </button>

              <button
                type="button"
                onClick={resetForm}
                className="btn-secondary"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Classes List */}
      <div className="card">
        <h2 className="text-xl font-semibold mb-6">Existing Classes</h2>

        {loading && !classes.length ? (
          <div className="text-center py-8">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600 mx-auto"></div>
          </div>
        ) : classes.length === 0 ? (
          <p className="text-center text-gray-500 py-8">No classes found. Create your first class above.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Class Name</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Teacher</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Secretary</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Quarter</th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">Actions</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {classes.map((classItem) => {
                  const quarter = quarters.find((q) => String(q.id) === String(classItem.quarter_id));
                  return (
                    <tr key={classItem.id} className="hover:bg-gray-50">
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm font-medium text-gray-900">{classItem.class_name}</div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm text-gray-600">{classItem.teacher_name}</div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm text-gray-600">{classItem.secretary_name}</div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm text-gray-600">
                          {quarter ? `${quarter.name} ${quarter.year}` : 'N/A'}
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                        <div className="flex justify-end space-x-2">
                          <button
                            onClick={() => handleEdit(classItem)}
                            className="text-blue-600 hover:text-blue-900"
                            title="Edit class"
                          >
                            <Edit2 className="h-5 w-5" />
                          </button>
                          <button
                            onClick={() => handleDelete(classItem.id)}
                            className="text-red-600 hover:text-red-900"
                            title="Delete class"
                          >
                            <Trash2 className="h-5 w-5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Class Members Management */}
      <div className="card">
        <h2 className="text-xl font-semibold mb-6 flex items-center">
          <Users className="h-6 w-6 mr-2 text-indigo-600" />
          Manage Class Members
        </h2>

        <div className="space-y-4">
          <div>
            <label className="label">Select Class</label>
            <select
              className="input max-w-md"
              value={selectedClassForMembers}
              onChange={(e) => handleClassSelectForMembers(e.target.value)}
            >
              <option value="">Choose a class to manage members</option>
              {classes.map((classItem) => (
                <option key={classItem.id} value={classItem.id}>
                  {classItem.class_name} - {classItem.teacher_name}
                </option>
              ))}
            </select>
          </div>

          {selectedClassForMembers && (
            <>
              <div className="flex space-x-2">
                <input
                  type="text"
                  className="input flex-1 max-w-md"
                  placeholder="Enter member name (e.g., John Doe)"
                  value={newMemberName}
                  onChange={(e) => setNewMemberName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddMember();
                    }
                  }}
                />
                <button
                  onClick={handleAddMember}
                  disabled={loading || !newMemberName.trim()}
                  className="btn-primary flex items-center space-x-2"
                >
                  <Plus className="h-5 w-5" />
                  <span>Add Member</span>
                </button>
              </div>

              <div className="mt-6">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <h3 className="text-sm font-semibold text-gray-700">
                    Class Members ({classMembers.length})
                  </h3>
                  {classMembers.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                      {selectedMemberIds.length > 0 && (
                        <button
                          type="button"
                          onClick={handleDeleteSelectedMembers}
                          disabled={loading}
                          className="text-sm text-white bg-red-600 hover:bg-red-700 font-medium flex items-center space-x-1 disabled:opacity-50 px-2.5 py-1 rounded-md"
                        >
                          <Trash2 className="h-4 w-4" />
                          <span>Remove selected ({selectedMemberIds.length})</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleDeleteAllMembers}
                        disabled={loading}
                        className="text-sm text-red-600 hover:text-red-800 font-medium flex items-center space-x-1 disabled:opacity-50"
                      >
                        <Trash2 className="h-4 w-4" />
                        <span>Remove all members</span>
                      </button>
                    </div>
                  )}
                </div>

                {classMembers.length > 0 && (
                  <label className="flex items-center gap-2 text-xs text-gray-600 mb-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allMembersSelected}
                      onChange={toggleSelectAllMembers}
                      className="rounded border-gray-300 text-primary-600 focus:ring-primary-500"
                    />
                    <span>Select all in this class</span>
                  </label>
                )}

                {loading && !classMembers.length ? (
                  <div className="text-center py-4">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600 mx-auto"></div>
                  </div>
                ) : classMembers.length === 0 ? (
                  <p className="text-gray-500 text-sm">No members in this class yet.</p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {classMembers.map((member) => (
                      <div
                        key={member.id}
                        className={`flex items-center justify-between p-3 rounded-lg border hover:bg-gray-100 ${
                          selectedMemberIds.includes(member.id)
                            ? 'bg-red-50 border-red-200'
                            : 'bg-gray-50 border-gray-200'
                        }`}
                      >
                        <label className="flex items-center gap-2 min-w-0 cursor-pointer flex-1">
                          <input
                            type="checkbox"
                            checked={selectedMemberIds.includes(member.id)}
                            onChange={() => toggleMemberSelection(member.id)}
                            className="rounded border-gray-300 text-primary-600 focus:ring-primary-500 flex-shrink-0"
                          />
                          <span className="text-sm font-medium text-gray-900 truncate">
                            {member.member_name}
                          </span>
                        </label>
                        <button
                          onClick={() => handleDeleteMember(member.id)}
                          className="text-red-600 hover:text-red-900 flex-shrink-0 ml-2"
                          title="Remove member"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default ClassManagement;