/**
 * STS Management System
 * School Out-Post Management & Permanent QR Badge Generator
 */

import React, { useState, useEffect, useRef } from 'react';
import { School, Department } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { getSchoolRadiusMeters } from '../../utils/geofence';
import QRCode from 'qrcode';
import {
  School as SchoolIcon,
  Plus,
  QrCode,
  MapPin,
  Printer,
  Download,
  CheckCircle2,
  X,
  Sparkles,
  Search,
  Globe,
  Sliders,
  Pencil,
  Trash2,
  AlertTriangle,
  ImagePlus,
  Loader2
} from 'lucide-react';

const optimizeSchoolImage = async (file: File): Promise<Blob> => {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This browser could not prepare the school image.');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/webp', 0.82));
    if (!blob || blob.type !== 'image/webp') throw new Error('This browser cannot optimize school images to WebP.');
    if (blob.size > 4 * 1024 * 1024) throw new Error('The optimized picture is still too large. Choose a smaller image.');
    return blob;
  } finally {
    bitmap.close();
  }
};

export const SchoolManagement: React.FC = () => {
  const { token } = useAuth();
  const [schools, setSchools] = useState<School[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [selectedQrSchool, setSelectedQrSchool] = useState<School | null>(null);
  const [qrCanvasUrl, setQrCanvasUrl] = useState<string>('');

  // Edit School State
  const [editingSchool, setEditingSchool] = useState<School | null>(null);
  const [deletingSchool, setDeletingSchool] = useState<School | null>(null);

  // New/Edit School Form State
  const [name, setName] = useState('');
  const [district, setDistrict] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [latitude, setLatitude] = useState<number>(5.5580);
  const [longitude, setLongitude] = useState<number>(-0.1982);
  const [attendanceRadiusMeters, setAttendanceRadiusMeters] = useState<number>(100);
  const [requiredDurationMinutes, setRequiredDurationMinutes] = useState<number>(60);
  const [marksAvailable, setMarksAvailable] = useState<number>(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [pendingImages, setPendingImages] = useState<Record<string, { file: File; previewUrl: string }>>({});
  const [imageBusySchoolId, setImageBusySchoolId] = useState<string | null>(null);
  const [imageMessage, setImageMessage] = useState('');
  const [schoolMessage, setSchoolMessage] = useState('');
  const previewUrls = useRef(new Set<string>());

  useEffect(() => {
    loadSchoolsAndDepts();
  }, [token]);

  useEffect(() => () => {
    previewUrls.current.forEach(url => URL.revokeObjectURL(url));
    previewUrls.current.clear();
  }, []);

  // No automatic polling: reload only after page load or an explicit refresh action.

  const loadSchoolsAndDepts = async () => {
    try {
      const [schRes, deptRes] = await Promise.all([
        fetch('/api/schools', { headers: token ? { Authorization: `Bearer ${token}` } : {} }).catch(() => null),
        fetch('/api/departments-programmes', { headers: token ? { Authorization: `Bearer ${token}` } : {} }).catch(() => null)
      ]);

      if (schRes && schRes.ok) {
        const data = await schRes.json().catch(() => ({}));
        setSchools(data.schools || []);
      }

      if (deptRes && deptRes.ok) {
        const data = await deptRes.json().catch(() => ({}));
        setDepartments(data.departments || []);
        if (data.departments?.length > 0) {
          setDepartmentId(data.departments[0].id);
        }
      }
    } catch (err) {
      console.warn('Unable to load school details from server:', err);
    }
  };

  const handleCreateSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || latitude === undefined || longitude === undefined) return;

    try {
      setIsSubmitting(true);
      setSchoolMessage('');
      const res = await fetch('/api/schools', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({
          name,
          district,
          departmentId,
          latitude,
          longitude,
          attendanceRadiusMeters,
          requiredDurationMinutes,
          marksAvailable
        })
      });

      if (res.ok) {
        setSchoolMessage('School created successfully.');
        setIsCreateModalOpen(false);
        setName('');
        setDistrict('');
        loadSchoolsAndDepts();
      } else {
        const data = await res.json().catch(() => ({}));
        setSchoolMessage(data.error || 'Unable to create the school. Please try again.');
      }
    } catch (err) {
      console.error('Error creating school:', err);
      setSchoolMessage('Network error — unable to create the school. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOpenEditModal = (school: School) => {
    setEditingSchool(school);
    setName(school.name);
    setDistrict(school.district || '');
    setDepartmentId(school.departmentId || (departments[0]?.id || ''));
    setLatitude(school.latitude);
    setLongitude(school.longitude);
    setAttendanceRadiusMeters(getSchoolRadiusMeters(school));
    setRequiredDurationMinutes(school.requiredDurationMinutes || 60);
    setMarksAvailable(school.marksAvailable || 1);
  };

  const handleUpdateSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSchool || !name || latitude === undefined || longitude === undefined) return;

    try {
      setIsSubmitting(true);
      setSchoolMessage('');
      const res = await fetch(`/api/schools/${editingSchool.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({
          name,
          district,
          departmentId,
          latitude,
          longitude,
          attendanceRadiusMeters,
          requiredDurationMinutes,
          marksAvailable
        })
      });

      if (res.ok) {
        setSchoolMessage('School updated successfully.');
        setEditingSchool(null);
        setName('');
        setDistrict('');
        loadSchoolsAndDepts();
      } else {
        const data = await res.json().catch(() => ({}));
        setSchoolMessage(data.error || 'Unable to update the school. Please try again.');
      }
    } catch (err) {
      console.error('Error updating school:', err);
      setSchoolMessage('Network error — unable to update the school. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteSchool = async () => {
    if (!deletingSchool) return;

    try {
      setIsSubmitting(true);
      setSchoolMessage('');
      const res = await fetch(`/api/schools/${deletingSchool.id}`, {
        method: 'DELETE',
        headers: token ? { Authorization: 'Bearer ' + token } : {}
      });

      if (res.ok) {
        setSchoolMessage('School deleted successfully.');
        setDeletingSchool(null);
        loadSchoolsAndDepts();
      } else {
        const data = await res.json().catch(() => ({}));
        setSchoolMessage(data.error || 'Unable to delete the school. Please try again.');
      }
    } catch (err) {
      console.error('Error deleting school:', err);
      setSchoolMessage('Network error — unable to delete the school. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleViewQrCode = async (school: School) => {
    setSelectedQrSchool(school);
    try {
      // Encode full app URL so scanning with phone camera opens the app directly instead of raw text
      const qrPayload = `${window.location.origin}/?qr=${encodeURIComponent(school.qrCodeToken)}`;
      const url = await QRCode.toDataURL(qrPayload, {
        width: 300,
        margin: 2,
        color: {
          dark: '#064e3b',
          light: '#ffffff'
        }
      });
      setQrCanvasUrl(url);
    } catch (err) {
      console.error('Failed to generate QR code:', err);
    }
  };

  const handleSelectSchoolImage = (schoolId: string, file?: File) => {
    setImageMessage('');
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setImageMessage('Choose a JPEG, PNG, or WebP image.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setImageMessage('School images must be 5 MB or smaller.');
      return;
    }
    const previous = pendingImages[schoolId];
    if (previous) {
      URL.revokeObjectURL(previous.previewUrl);
      previewUrls.current.delete(previous.previewUrl);
    }
    const previewUrl = URL.createObjectURL(file);
    previewUrls.current.add(previewUrl);
    setPendingImages(current => ({ ...current, [schoolId]: { file, previewUrl } }));
  };

  const handleSaveSchoolImage = async (school: School) => {
    const selection = pendingImages[school.id];
    if (!selection || imageBusySchoolId) return;
    setImageBusySchoolId(school.id);
    setImageMessage('');
    try {
      const optimizedImage = await optimizeSchoolImage(selection.file);
      const dataUri = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Could not read this image.'));
        reader.onerror = () => reject(new Error('Could not read this image.'));
        reader.readAsDataURL(optimizedImage);
      });
      const response = await fetch(`/api/schools/${encodeURIComponent(school.id)}/image`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ mimeType: optimizedImage.type, base64: dataUri.split(',')[1] })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'School picture could not be saved.');
      setSchools(current => current.map(item => item.id === school.id ? data.school : item));
      URL.revokeObjectURL(selection.previewUrl);
      previewUrls.current.delete(selection.previewUrl);
      setPendingImages(current => {
        const next = { ...current };
        delete next[school.id];
        return next;
      });
      setImageMessage(`${school.name} picture saved.`);
    } catch (error) {
      setImageMessage(error instanceof Error ? error.message : 'School picture could not be saved.');
    } finally {
      setImageBusySchoolId(null);
    }
  };

  const handleRemoveSchoolImage = async (school: School) => {
    if (!school.imagePath || imageBusySchoolId) return;
    setImageBusySchoolId(school.id);
    setImageMessage('');
    try {
      const response = await fetch(`/api/schools/${encodeURIComponent(school.id)}/image`, {
        method: 'DELETE',
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'School picture could not be removed.');
      setSchools(current => current.map(item => item.id === school.id ? data.school : item));
      setImageMessage(`${school.name} picture removed.`);
    } catch (error) {
      setImageMessage(error instanceof Error ? error.message : 'School picture could not be removed.');
    } finally {
      setImageBusySchoolId(null);
    }
  };

  const filteredSchools = schools.filter(s =>
    `${s.name} ${s.district || ''} ${s.departmentName} ${s.qrCodeToken}`.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="space-y-6">
      {/* Header Controls */}
      <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-black text-slate-900 flex items-center gap-2">
            <SchoolIcon className="w-6 h-6 text-emerald-600" />
            School Out-Post &amp; QR Geofence Registry
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Configure school locations, permanent QR plaques, and GPS attendance radius.
          </p>
        </div>

        <div className="flex items-center gap-3 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search school or QR code..."
              className="w-full pl-9 pr-3.5 py-2 text-xs rounded-xl border border-slate-200 focus:ring-2 focus:ring-emerald-500 bg-white"
            />
          </div>

          <button
            onClick={() => setIsCreateModalOpen(true)}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-lg shadow-xs flex items-center gap-1.5 transition-all shrink-0"
          >
            <Plus className="w-4 h-4" />
            New School Out-Post
          </button>
        </div>
      </div>

      {/* Schools Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {filteredSchools.map((school) => (
          <div
            key={school.id}
            className="rounded-xl bg-white p-4 shadow-sm border border-slate-100 hover:border-slate-200 transition-all flex flex-col justify-between"
          >
            <div className="space-y-3">
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                {pendingImages[school.id] ? (
                  <img src={pendingImages[school.id].previewUrl} alt={`Preview of ${school.name}`} className="h-28 w-full object-cover" />
                ) : school.imageUrl ? (
                  <img src={school.imageUrl} alt={`${school.name}`} loading="lazy" decoding="async" className="h-28 w-full object-cover" />
                ) : (
                  <div className="flex h-28 flex-col items-center justify-center gap-2 text-xs text-slate-500">
                    <SchoolIcon className="h-8 w-8 text-slate-400" />
                    <span>No school picture uploaded</span>
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2 p-3">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-white">
                    <ImagePlus className="h-4 w-4" />
                    {school.imageUrl ? 'Replace picture' : 'Choose picture'}
                    <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={event => { handleSelectSchoolImage(school.id, event.currentTarget.files?.[0]); event.currentTarget.value = ''; }} />
                  </label>
                  {pendingImages[school.id] && <button type="button" disabled={imageBusySchoolId !== null} onClick={() => void handleSaveSchoolImage(school)} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{imageBusySchoolId === school.id ? 'Saving...' : 'Save picture'}</button>}
                  {school.imagePath && <button type="button" disabled={imageBusySchoolId !== null} onClick={() => void handleRemoveSchoolImage(school)} className="rounded-lg border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700 disabled:opacity-50">Remove</button>}
                </div>
              </div>
              <div className="flex items-start justify-between gap-2">
                <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-600 shrink-0">
                  <SchoolIcon className="w-5 h-5" />
                </div>
                <span className="px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-[10px] font-bold uppercase tracking-wider">
                  {school.status}
                </span>
              </div>

              <div>
                <h3 className="font-bold text-base text-slate-900">{school.name}</h3>
                <div className="flex items-center gap-2 mt-0.5">
                  <p className="text-xs text-slate-500 font-medium">{school.departmentName}</p>
                  {school.district && (
                    <span className="px-2 py-0.5 rounded-full bg-yellow-100 text-yellow-900 font-bold text-[10px] border border-yellow-200">
                      📍 {school.district}
                    </span>
                  )}
                </div>
              </div>

              {/* GPS Geofence details */}
              <div className="p-3 rounded-xl bg-slate-50/70 border border-slate-100 text-xs space-y-1">
                <div className="flex items-center gap-1.5 text-slate-700 font-medium">
                  <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Lat: {school.latitude}, Lng: {school.longitude}</span>
                </div>
                <div className="flex items-center gap-1.5 text-slate-700 font-medium">
                  <Sliders className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Attendance Radius: <strong className="text-emerald-700">{school.attendanceRadiusMeters} meters</strong></span>
                </div>
              </div>

              {/* QR Token */}
              <div className="p-2.5 rounded-xl bg-slate-900 text-white font-mono text-xs flex items-center justify-between">
                <span className="text-[10px] text-emerald-400 font-bold uppercase tracking-wider">QR Token</span>
                <span className="font-bold">{school.qrCodeToken}</span>
              </div>
            </div>

              {/* Card Footer Actions */}
            <div className="pt-4 mt-4 border-t border-slate-100 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-slate-500 font-bold">
                  {school.studentCount || 0} Students Assigned
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => handleOpenEditModal(school)}
                    className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition-all text-xs font-bold flex items-center gap-1"
                    title="Edit Longitude, Latitude & Geofence"
                  >
                    <Pencil className="w-3.5 h-3.5 text-slate-700" />
                    <span>Edit</span>
                  </button>
                  <button
                    onClick={() => setDeletingSchool(school)}
                    className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 transition-all text-xs font-bold flex items-center gap-1"
                    title="Delete School Out-Post"
                  >
                    <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                  </button>
                </div>
              </div>

              <button
                onClick={() => handleViewQrCode(school)}
                className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-xs flex items-center justify-center gap-1.5 transition-all"
              >
                <QrCode className="w-3.5 h-3.5" />
                View &amp; Print QR Plaque
              </button>
            </div>
          </div>
        ))}
      </div>

      {schoolMessage && <p role={schoolMessage.includes('successfully') ? 'status' : 'alert'} className={`rounded-lg border px-3 py-2 text-xs ${schoolMessage.includes('successfully') ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-800'}`}>{schoolMessage}</p>}
      {imageMessage && <p role="status" className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700">{imageMessage}</p>}

      {/* CREATE SCHOOL MODAL */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-emerald-950/70 backdrop-blur-sm animate-in fade-in">
          <div className="max-w-lg w-full bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="bg-gradient-to-r from-emerald-950 to-emerald-800 p-6 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <SchoolIcon className="w-6 h-6 text-yellow-400" />
                <div>
                  <h3 className="font-bold text-lg">Create New School Out-Post</h3>
                  <p className="text-xs text-emerald-200">System Permanent QR Mapping</p>
                </div>
              </div>
              <button
                onClick={() => setIsCreateModalOpen(false)}
                className="p-1 rounded-full hover:bg-white/20 text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateSchool} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1">
                  School Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={e => setName(e.target.value)}
                  placeholder="e.g. Accra High STS Out Post"
                  className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1">
                  Department <span className="text-rose-500">*</span>
                </label>
                <select
                  value={departmentId}
                  onChange={e => setDepartmentId(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-300 bg-white focus:ring-2 focus:ring-emerald-500"
                >
                  {departments.map(d => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.code})
                    </option>
                  ))}
                </select>
              </div>

              {/* GPS Coordinates Grid */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1">
                    GPS Latitude <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    step="0.0001"
                    required
                    value={latitude}
                    onChange={e => setLatitude(parseFloat(e.target.value))}
                    className="w-full px-3.5 py-2.5 text-xs font-mono rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1">
                    GPS Longitude <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    step="0.0001"
                    required
                    value={longitude}
                    onChange={e => setLongitude(parseFloat(e.target.value))}
                    className="w-full px-3.5 py-2.5 text-xs font-mono rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              {/* Radius Slider */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-slate-800">
                    Attendance Radius (Meters): <span className="text-emerald-700 font-mono">{attendanceRadiusMeters}m</span>
                  </label>
                </div>
                <input
                  type="range"
                  min="30"
                  max="5000"
                  step="10"
                  value={attendanceRadiusMeters}
                  onChange={e => setAttendanceRadiusMeters(Number(e.target.value))}
                  className="w-full accent-emerald-600"
                />
                <span className="text-[10px] text-slate-400">
                  Set the radius for this school only (30m to 5,000m).
                </span>
              </div>

              {/* Attendance Duration & Marks Settings */}
              <div className="grid grid-cols-2 gap-3 pt-2">
                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1">
                    Required Duration (Minutes)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="720"
                    required
                    value={requiredDurationMinutes}
                    onChange={e => setRequiredDurationMinutes(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 text-xs font-mono rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-500"
                  />
                  <span className="text-[10px] text-slate-400">Default: 60 mins</span>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1">
                    Marks Available
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    required
                    value={marksAvailable}
                    onChange={e => setMarksAvailable(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 text-xs font-mono rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-500"
                  />
                  <span className="text-[10px] text-slate-400">Default: 1 mark</span>
                </div>
              </div>

              {/* Submit Footer */}
              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-6 py-2.5 text-xs font-bold text-emerald-950 bg-yellow-400 rounded-xl hover:bg-yellow-300 shadow-md flex items-center gap-1.5"
                >
                  {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  {isSubmitting ? 'Saving...' : 'Save School Out-Post'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT SCHOOL MODAL */}
      {editingSchool && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-emerald-950/70 backdrop-blur-sm animate-in fade-in">
          <div className="max-w-lg w-full bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="bg-gradient-to-r from-slate-900 to-emerald-950 p-6 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Pencil className="w-5 h-5 text-yellow-400" />
                <div>
                  <h3 className="font-bold text-lg">Edit School Out-Post Geofence</h3>
                  <p className="text-xs text-slate-300">Update Coordinates &amp; Radius for {editingSchool.name}</p>
                </div>
              </div>
              <button
                onClick={() => setEditingSchool(null)}
                className="p-1 rounded-full hover:bg-white/20 text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUpdateSchool} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1">
                  School Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={e => setName(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1">
                  District / Location Tag
                </label>
                <input
                  type="text"
                  value={district}
                  onChange={e => setDistrict(e.target.value)}
                  placeholder="e.g. Accra Central / Osu"
                  className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1">
                  Department
                </label>
                <select
                  value={departmentId}
                  onChange={e => setDepartmentId(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-300 bg-white focus:ring-2 focus:ring-emerald-500"
                >
                  {departments.map(d => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.code})
                    </option>
                  ))}
                </select>
              </div>

              {/* GPS Coordinates Grid */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1">
                    GPS Latitude <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    step="0.000001"
                    required
                    value={latitude}
                    onChange={e => setLatitude(parseFloat(e.target.value))}
                    className="w-full px-3.5 py-2.5 text-xs font-mono rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1">
                    GPS Longitude <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    step="0.000001"
                    required
                    value={longitude}
                    onChange={e => setLongitude(parseFloat(e.target.value))}
                    className="w-full px-3.5 py-2.5 text-xs font-mono rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              {/* Radius Slider */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-slate-800">
                    Attendance Radius (Meters): <span className="text-emerald-700 font-mono">{attendanceRadiusMeters}m</span>
                  </label>
                </div>
                <input
                  type="range"
                  min="30"
                  max="5000"
                  step="10"
                  value={attendanceRadiusMeters}
                  onChange={e => setAttendanceRadiusMeters(Number(e.target.value))}
                  className="w-full accent-emerald-600"
                />
                <span className="text-[10px] text-slate-400">
                  Defines the authorized circular perimeter for student GPS verification.
                </span>
              </div>

              {/* Attendance Duration & Marks Settings */}
              <div className="grid grid-cols-2 gap-3 pt-2">
                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1">
                    Required Duration (Minutes)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="720"
                    required
                    value={requiredDurationMinutes}
                    onChange={e => setRequiredDurationMinutes(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 text-xs font-mono rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-500"
                  />
                  <span className="text-[10px] text-slate-400">Default: 60 mins</span>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1">
                    Marks Available
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    required
                    value={marksAvailable}
                    onChange={e => setMarksAvailable(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 text-xs font-mono rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-500"
                  />
                  <span className="text-[10px] text-slate-400">Default: 1 mark</span>
                </div>
              </div>

              {/* Submit Footer */}
              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingSchool(null)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-6 py-2.5 text-xs font-black text-emerald-950 bg-yellow-400 hover:bg-yellow-300 rounded-xl shadow-md flex items-center gap-1.5"
                >
                  {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  {isSubmitting ? 'Saving Changes...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deletingSchool && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in">
          <div className="max-w-md w-full bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden p-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>

            <div>
              <h3 className="font-extrabold text-lg text-slate-900">Delete School Out-Post?</h3>
              <p className="text-xs text-slate-500 mt-1">
                Are you sure you want to permanently delete <strong className="text-slate-800">{deletingSchool.name}</strong>?
                Assigned students will lose their school association.
              </p>
            </div>

            <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-[11px] text-rose-800 font-mono">
              QR Token: {deletingSchool.qrCodeToken}
            </div>

            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                onClick={() => setDeletingSchool(null)}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteSchool}
                disabled={isSubmitting}
                className="px-5 py-2.5 text-xs font-black text-white bg-rose-600 hover:bg-rose-700 rounded-xl shadow-md flex items-center gap-1.5"
              >
                {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                {isSubmitting ? 'Deleting...' : 'Yes, Delete School'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PRINTABLE QR BADGE MODAL */}
      {selectedQrSchool && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-emerald-950/80 backdrop-blur-md animate-in fade-in">
          <div className="max-w-md w-full bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden text-center p-6 space-y-5">
            <div className="flex justify-between items-center pb-2 border-b border-slate-100">
              <span className="text-xs font-bold text-emerald-800 uppercase tracking-wider">
                Official School QR Badge Plaque
              </span>
              <button
                onClick={() => setSelectedQrSchool(null)}
                className="p-1 rounded-full hover:bg-slate-100 text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Printable Badge Area */}
            <div className="p-6 rounded-3xl bg-gradient-to-br from-emerald-950 via-emerald-900 to-amber-600 text-white shadow-2xl space-y-4">
              <div className="text-[10px] font-black uppercase text-yellow-300 tracking-widest">
                STS OUT PROGRAMME • MINISTRY OF EDUCATION
              </div>

              <h3 className="text-xl font-black text-white">{selectedQrSchool.name}</h3>

              {qrCanvasUrl ? (
                <div className="p-4 bg-white rounded-2xl inline-block shadow-xl">
                  <img src={qrCanvasUrl} alt={selectedQrSchool.qrCodeToken} className="w-52 h-52 mx-auto" />
                </div>
              ) : (
                <div className="w-52 h-52 mx-auto bg-slate-200 animate-pulse rounded-2xl" />
              )}

              <div className="font-mono text-sm font-bold text-yellow-300 bg-black/40 py-2 px-4 rounded-xl">
                {selectedQrSchool.qrCodeToken}
              </div>

              <p className="text-[11px] text-emerald-100">
                Scan using STS Out-Programme Mobile App to verify attendance location.
              </p>
            </div>

            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                onClick={() => window.print()}
                disabled={!qrCanvasUrl}
                className="px-5 py-2.5 bg-yellow-400 hover:bg-yellow-300 text-emerald-950 font-bold text-xs rounded-xl shadow-md flex items-center gap-2"
              >
                <Printer className="w-4 h-4" />
                Print Physical Plaque Badge
              </button>
            </div>
          </div>
          <section id="school-qr-print" className="hidden" aria-label="School check-in QR code print layout">
            <h1>{selectedQrSchool.name}</h1>
            {qrCanvasUrl && <img src={qrCanvasUrl} alt={`${selectedQrSchool.name} check-in QR code`} />}
            <p>Scan this QR code to check in.</p>
            <p>Follow the instructions displayed after scanning.</p>
          </section>
        </div>
      )}
    </div>
  );
};
