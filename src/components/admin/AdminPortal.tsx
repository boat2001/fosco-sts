import { browserStorage } from '../../utils/browserCompatibility';
/**
 * STS Management System
 * Main Executive Admin Portal Container
 */

import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Users,
  School,
  Calendar,
  FileText,
  ShieldAlert,
  Clock,
  Layers,
  TimerReset,
  UserCog,
  UserRoundCog,
  ClipboardCheck,
  Trophy,
  UserPlus,
  FileCheck2,
  Settings as SettingsIcon
} from 'lucide-react';
import { PortalSidebar, PortalNavSection } from './PortalSidebar';

const AdminDashboardHome = React.lazy(() => import('./AdminDashboardHome').then(module => ({ default: module.AdminDashboardHome })));
const StudentManagement = React.lazy(() => import('./StudentManagement').then(module => ({ default: module.StudentManagement })));
const SchoolManagement = React.lazy(() => import('./SchoolManagement').then(module => ({ default: module.SchoolManagement })));
const SchoolAttendance = React.lazy(() => import('./SchoolAttendance').then(module => ({ default: module.SchoolAttendance })));
const ReportsModule = React.lazy(() => import('./ReportsModule').then(module => ({ default: module.ReportsModule })));
const AuditLogs = React.lazy(() => import('./AuditLogs').then(module => ({ default: module.AuditLogs })));
const SemesterManagement = React.lazy(() => import('./SemesterManagement').then(module => ({ default: module.SemesterManagement })));
const LevelDashboard = React.lazy(() => import('./LevelDashboard').then(module => ({ default: module.LevelDashboard })));
const CheckinSchedule = React.lazy(() => import('./CheckinSchedule').then(module => ({ default: module.CheckinSchedule })));
const StaffManagement = React.lazy(() => import('./StaffManagement').then(module => ({ default: module.StaffManagement })));
const PresentationSettings = React.lazy(() => import('./PresentationSettings').then(module => ({ default: module.PresentationSettings })));
const FinalScores = React.lazy(() => import('./FinalScores').then(module => ({ default: module.FinalScores })));
const AssessmentOfficerManagement = React.lazy(() => import('./AssessmentOfficerManagement').then(module => ({ default: module.AssessmentOfficerManagement })));
const ConcernRoom = React.lazy(() => import('./ConcernRoom').then(module => ({ default: module.ConcernRoom })));
const IntroductionLetterManagement = React.lazy(() => import('./IntroductionLetterManagement').then(module => ({ default: module.IntroductionLetterManagement })));
const AttendanceActivity = React.lazy(() => import('./AttendanceActivity').then(module => ({ default: module.AttendanceActivity })));

type AdminPortalProps = {
  navOpen: boolean;
  onCloseNavigation: () => void;
};

type CoordinatorTab = 'OVERVIEW' | 'STUDENTS' | 'SCHOOLS' | 'ATTENDANCE' | 'REPORTS' | 'AUDIT' | 'SEMESTERS' | 'LEVELS' | 'CHECKIN' | 'STAFF' | 'PRESENTATION' | 'FINAL_SCORES' | 'ASSESSMENT_OFFICER' | 'CONCERN_ROOM' | 'INTRODUCTION_LETTER' | 'CHECK_IN' | 'CHECK_OUT' | 'HISTORY';

const COORDINATOR_NAV: PortalNavSection<CoordinatorTab>[] = [
  { items: [{ id: 'OVERVIEW', label: 'Overview', icon: LayoutDashboard }] },
  {
    title: 'People & schools',
    items: [
      { id: 'STUDENTS', label: 'Students & assignments', icon: Users },
      { id: 'SCHOOLS', label: 'Schools', icon: School },
      {
        id: 'auth',
        label: 'Staff accounts',
        icon: UserRoundCog,
        children: [
          { id: 'STAFF', label: 'Supervisors', icon: UserRoundCog },
          { id: 'ASSESSMENT_OFFICER', label: 'Assessment officers', icon: UserPlus }
        ]
      }
    ]
  },
  {
    title: 'Attendance',
    items: [
      { id: 'ATTENDANCE', label: 'School attendance', icon: Calendar },
      { id: 'HISTORY', label: 'Attendance history', icon: Clock },
      { id: 'LEVELS', label: 'Level dashboard', icon: Layers }
    ]
  },
  {
    title: 'Programme',
    items: [
      { id: 'FINAL_SCORES', label: 'STS final scores', icon: Trophy },
      { id: 'CONCERN_ROOM', label: 'Concern room', icon: ShieldAlert },
      { id: 'INTRODUCTION_LETTER', label: 'Introduction letters', icon: FileCheck2 }
    ]
  },
  {
    title: 'Settings',
    items: [
      {
        id: 'settings',
        label: 'Settings',
        icon: SettingsIcon,
        children: [
          { id: 'PRESENTATION', label: 'Presentation settings', icon: ClipboardCheck },
          { id: 'SEMESTERS', label: 'Semester control', icon: Clock },
          { id: 'CHECKIN', label: 'Check-in & out schedule', icon: TimerReset },
          { id: 'REPORTS', label: 'Executive report', icon: FileText },
          { id: 'AUDIT', label: 'Security audit trail', icon: ShieldAlert }
        ]
      }
    ]
  }
];

export const AdminPortal: React.FC<AdminPortalProps> = ({ navOpen, onCloseNavigation }) => {
  const [activeTab, setActiveTab] = useState<CoordinatorTab>(() => {
    const savedTab = browserStorage.getItem('sts-coordinator-active-tab');
    return (savedTab as CoordinatorTab) || 'OVERVIEW';
  });

  useEffect(() => {
    browserStorage.setItem('sts-coordinator-active-tab', activeTab);
  }, [activeTab]);
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => { window.removeEventListener('online', handleOnline); window.removeEventListener('offline', handleOffline); };
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 lg:flex">
      <PortalSidebar<CoordinatorTab>
        title="STS Coordinator"
        sections={COORDINATOR_NAV}
        activeTab={activeTab}
        onSelect={setActiveTab}
        mobileOpen={navOpen}
        onCloseMobile={onCloseNavigation}
      />
      <div className="min-w-0 flex-1">
      {/* Tab Body */}
      <div className="mx-auto max-w-7xl px-4 pb-24 pt-6 sm:px-6 lg:px-8">
        {activeTab === 'OVERVIEW' && (
          <AdminDashboardHome onNavigateTab={(tab) => setActiveTab(tab)} />
        )}
{activeTab === 'STUDENTS' && <StudentManagement />}
        {activeTab === 'STAFF' && <StaffManagement />}
        {activeTab === 'PRESENTATION' && <PresentationSettings />}
        {activeTab === 'FINAL_SCORES' && <FinalScores />}
        {activeTab === 'ASSESSMENT_OFFICER' && <AssessmentOfficerManagement />}
        {activeTab === 'CONCERN_ROOM' && <ConcernRoom />}
        {activeTab === 'SCHOOLS' && <SchoolManagement />}
        {activeTab === 'ATTENDANCE' && <SchoolAttendance />}
        {activeTab === 'CHECK_IN' && <AttendanceActivity initialMode="CHECK_IN" />}
        {activeTab === 'CHECK_OUT' && <AttendanceActivity initialMode="CHECK_OUT" />}
        {activeTab === 'HISTORY' && <AttendanceActivity initialMode="HISTORY" />}
        {activeTab === 'REPORTS' && <ReportsModule />}
{activeTab === 'AUDIT' && <AuditLogs />}
        {activeTab === 'SEMESTERS' && <SemesterManagement />}
        {activeTab === 'LEVELS' && <LevelDashboard />}
        {activeTab === 'CHECKIN' && <CheckinSchedule />}
        {activeTab === 'INTRODUCTION_LETTER' && <IntroductionLetterManagement />}
      </div>
      </div>
    </div>
  );
};
