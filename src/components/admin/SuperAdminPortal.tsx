import { browserStorage } from '../../utils/browserCompatibility';
import React, { useState } from 'react';
import { LayoutDashboard, Users, School, Upload, UserRoundCog, ShieldCheck, Clock3, FileText, ClipboardCheck, Settings, SlidersHorizontal, KeyRound } from 'lucide-react';
import { PortalSidebar, PortalNavSection } from './PortalSidebar';

const AdminDashboardHome = React.lazy(() => import('./AdminDashboardHome').then(module => ({ default: module.AdminDashboardHome })));
const StudentManagement = React.lazy(() => import('./StudentManagement').then(module => ({ default: module.StudentManagement })));
const SchoolManagement = React.lazy(() => import('./SchoolManagement').then(module => ({ default: module.SchoolManagement })));
const StaffManagement = React.lazy(() => import('./StaffManagement').then(module => ({ default: module.StaffManagement })));
const ReportsModule = React.lazy(() => import('./ReportsModule').then(module => ({ default: module.ReportsModule })));
const AuditLogs = React.lazy(() => import('./AuditLogs').then(module => ({ default: module.AuditLogs })));
const StudentBulkImport = React.lazy(() => import('./StudentBulkImport').then(module => ({ default: module.StudentBulkImport })));
const LecturerBulkImport = React.lazy(() => import('./LecturerBulkImport').then(module => ({ default: module.LecturerBulkImport })));
const SystemSettings = React.lazy(() => import('./SystemSettings').then(module => ({ default: module.SystemSettings })));
const SemesterManagement = React.lazy(() => import('./SemesterManagement').then(module => ({ default: module.SemesterManagement })));
const AdministrativeRoleManagement = React.lazy(() => import('./AdministrativeRoleManagement').then(module => ({ default: module.AdministrativeRoleManagement })));
const AttendanceActivity = React.lazy(() => import('./AttendanceActivity').then(module => ({ default: module.AttendanceActivity })));
const OutProgrammeControlRoom = React.lazy(() => import('./OutProgrammeControlRoom').then(module => ({ default: module.OutProgrammeControlRoom })));

type SuperAdminTab = 'OVERVIEW' | 'STUDENTS' | 'AUDIT' | 'SCHOOLS' | 'OUT_PROGRAMME' | 'SETTINGS' | 'SUPERVISORS' | 'COORDINATORS' | 'STUDENT_IMPORT' | 'LECTURERS' | 'SEMESTER MANAGEMENT' | 'REPORTS' | 'ACTIVITY_LOG' | 'CHECK_IN' | 'CHECK_OUT' | 'HISTORY';

const ADMIN_NAV: PortalNavSection<SuperAdminTab>[] = [
  { items: [{ id: 'OVERVIEW', label: 'Overview', icon: LayoutDashboard }] },
  {
    title: 'People & schools',
    items: [
      { id: 'STUDENTS', label: 'Students', icon: Users },
      { id: 'SCHOOLS', label: 'Schools', icon: School },
      {
        id: 'access',
        label: 'Staff accounts',
        icon: KeyRound,
        children: [
          { id: 'SUPERVISORS', label: 'Supervisors', icon: UserRoundCog },
          { id: 'COORDINATORS', label: 'STS Coordinators', icon: ShieldCheck }
        ]
      }
    ]
  },
  {
    title: 'Programme',
    items: [
      { id: 'OUT_PROGRAMME', label: 'Out Programme control room', icon: SlidersHorizontal },
      { id: 'HISTORY', label: 'Attendance history', icon: Clock3 }
    ]
  },
  {
    title: 'Settings',
    items: [
      { id: 'SEMESTER MANAGEMENT', label: 'Academic calendar', icon: Clock3 },
      { id: 'STUDENT_IMPORT', label: 'Import students', icon: Upload },
      { id: 'LECTURERS', label: 'Import lecturers', icon: UserRoundCog },
      { id: 'REPORTS', label: 'Reports', icon: FileText },
      { id: 'ACTIVITY_LOG', label: 'Activity log', icon: ClipboardCheck },
      { id: 'SETTINGS', label: 'System settings', icon: Settings }
    ]
  }
];

type SuperAdminPortalProps = {
  navOpen: boolean;
  onCloseNavigation: () => void;
};

export const SuperAdminPortal: React.FC<SuperAdminPortalProps> = ({ navOpen, onCloseNavigation }) => {
  const [activeTab, setActiveTab] = useState<SuperAdminTab>(() => {
    const savedTab = browserStorage.getItem('sts-admin-active-tab') as SuperAdminTab | null;
    return savedTab || 'OVERVIEW';
  });
  React.useEffect(() => {
    browserStorage.setItem('sts-admin-active-tab', activeTab);
  }, [activeTab]);
  return (
    <div className="min-h-screen bg-slate-50 lg:flex">
      <PortalSidebar<SuperAdminTab>
        title="Administrator"
        sections={ADMIN_NAV}
        activeTab={activeTab}
        onSelect={setActiveTab}
        mobileOpen={navOpen}
        onCloseMobile={onCloseNavigation}
      />
      <main className="min-w-0 flex-1 pb-24"><div className="mx-auto max-w-[1500px] px-4 py-4 sm:px-6 lg:px-8">
        {activeTab === 'OVERVIEW' && <AdminDashboardHome onNavigateTab={(tab) => { if (tab === 'STUDENTS') setActiveTab('STUDENTS'); if (tab === 'SCHOOLS') setActiveTab('SCHOOLS'); if (tab === 'REPORTS') setActiveTab('REPORTS'); if (tab === 'CHECK_IN') setActiveTab('CHECK_IN'); if (tab === 'CHECK_OUT') setActiveTab('CHECK_OUT'); if (tab === 'HISTORY') setActiveTab('HISTORY'); }} />}
        {activeTab === 'STUDENTS' && <StudentManagement />}
        {activeTab === 'STUDENT_IMPORT' && <StudentBulkImport />}
        {activeTab === 'SCHOOLS' && <SchoolManagement />}
        {activeTab === 'OUT_PROGRAMME' && <OutProgrammeControlRoom />}
        {activeTab === 'SUPERVISORS' && <StaffManagement />}
        {activeTab === 'COORDINATORS' && <AdministrativeRoleManagement role="STS_COORDINATOR" />}
        {activeTab === 'LECTURERS' && <LecturerBulkImport />}
        {activeTab === 'SEMESTER MANAGEMENT' && <SemesterManagement />}
        {activeTab === 'REPORTS' && <ReportsModule />}
        {activeTab === 'ACTIVITY_LOG' && <AuditLogs />}
        {activeTab === 'CHECK_IN' && <AttendanceActivity initialMode="CHECK_IN" />}
        {activeTab === 'CHECK_OUT' && <AttendanceActivity initialMode="CHECK_OUT" />}
        {activeTab === 'HISTORY' && <AttendanceActivity initialMode="HISTORY" />}
        {activeTab === 'AUDIT' && <AuditLogs />}
        {activeTab === 'SETTINGS' && <SystemSettings />}
      </div></main>
    </div>
  );
};
