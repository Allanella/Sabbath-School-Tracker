import React, { useState, useEffect } from "react";
import { Outlet, Link, useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import quarterService from "../../services/quarterService";

import {
  Menu,
  X,
  Home,
  Users,
  Calendar,
  BookOpen,
  FileText,
  DollarSign,
  LogOut,
  BarChart3,
  Heart,
  Search,
  TrendingUp,
  Trophy,
  Crown,
  Receipt,
  Download,
  History
} from "lucide-react";

const Layout = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [showInstallButton, setShowInstallButton] = useState(false);
  const [quarters, setQuarters] = useState([]);
  const [selectedQuarter, setSelectedQuarter] = useState(null);

  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const handler = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setShowInstallButton(true);
    };

    window.addEventListener("beforeinstallprompt", handler);
    window.addEventListener("pwa-install-available", () => setShowInstallButton(true));

    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      window.navigator.standalone === true;
    setShowInstallButton(!standalone);

    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  useEffect(() => {
    loadQuarters();
  }, []);

  const loadQuarters = async () => {
    try {
      const response = await quarterService.getAll();
      const allQuarters = Array.isArray(response) ? response : (response.data || []);

      // Show all quarters (not filtered by year)
      const quartersList = allQuarters;

      setQuarters(quartersList);

      // Check if there's a saved quarter in localStorage
      const savedQuarterId = localStorage.getItem('selectedQuarterId');

      if (savedQuarterId) {
        const savedQuarter = quartersList.find(q => q.id === savedQuarterId);
        if (savedQuarter) {
          setSelectedQuarter(savedQuarter);
          return;
        }
      }

      // Auto-select active quarter
      const active = quartersList.find(q => q.is_active);
      if (active) {
        setSelectedQuarter(active);
        localStorage.setItem('selectedQuarterId', active.id);
      } else if (quartersList.length > 0) {
        setSelectedQuarter(quartersList[0]);
        localStorage.setItem('selectedQuarterId', quartersList[0].id);
      }
    } catch (error) {
      console.error('Failed to load quarters:', error);
      setQuarters([]);
    }
  };

  const handleQuarterChange = async (quarterId) => {
    const quarter = quarters.find(q => q.id === quarterId);
    setSelectedQuarter(quarter);
    localStorage.setItem('selectedQuarterId', quarterId);

    // Auto-set as active quarter in database
    try {
      await quarterService.setActive(quarterId);

      // Update local state to reflect the change
      setQuarters(quarters.map(q => ({
        ...q,
        is_active: q.id === quarterId
      })));

      // Update selectedQuarter to reflect active status
      setSelectedQuarter({
        ...quarter,
        is_active: true
      });

      console.log(`✅ ${quarter.name} ${quarter.year} set as active quarter`);

      // If on Quarter Setup page, reload it
      if (location.pathname === '/admin/quarters') {
        window.location.reload();
      }
    } catch (error) {
      console.error('Failed to set active quarter:', error);
    }

    // Dispatch custom event to notify other components
    window.dispatchEvent(new CustomEvent('quarterChanged', {
      detail: { quarterId, quarter }
    }));
  };

  const handleInstall = async () => {
    const promptEvent = deferredPrompt || window.__deferredPwaPrompt;
    if (!promptEvent) {
      const iOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      alert(
        iOS
          ? 'To install: tap Share, then tap "Add to Home Screen".'
          : 'To install: open the browser menu and choose "Install app" or "Add to Home screen".'
      );
      return;
    }

    promptEvent.prompt();
    const { outcome } = await promptEvent.userChoice;

    if (outcome === "accepted") {
      setShowInstallButton(false);
    }

    window.__deferredPwaPrompt = null;
    setDeferredPrompt(null);
  };

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  const navigation = {
    admin: [
      { name: "Dashboard", href: "/admin", icon: Home },
      { name: "Users", href: "/admin/users", icon: Users },
      { name: "Enter Data", href: "/secretary/entry", icon: FileText },
      { name: "Payment Management", href: "/secretary/payments", icon: DollarSign },
      { name: "Member Search", href: "/reports/member-search", icon: Search },
      { name: "Class Search", href: "/reports/class-search", icon: BookOpen },
      { name: "Performance Comparison", href: "/reports/performance", icon: TrendingUp },
      { name: "Class Rankings", href: "/reports/rankings", icon: Trophy },
      { name: "Overall Champion", href: "/reports/champion", icon: Crown },
      { name: "Payment Report", href: "/reports/payments", icon: Receipt },
      { name: "Payment History", href: "/reports/payment-history", icon: History },
      { name: "Weekly Reports", href: "/reports/weekly", icon: FileText },
      { name: "Quarterly Reports", href: "/reports/quarterly", icon: BarChart3 },
      { name: "Financial Reports", href: "/reports/financial", icon: DollarSign },
    ],

    ss_secretary: [
      { name: "Dashboard", href: "/secretary", icon: Home },
      { name: "Enter Data", href: "/secretary/entry", icon: FileText },
      { name: "Payment Management", href: "/secretary/payments", icon: DollarSign },
      { name: "Member Search", href: "/reports/member-search", icon: Search },
      { name: "Class Search", href: "/reports/class-search", icon: BookOpen },
      { name: "Performance Comparison", href: "/reports/performance", icon: TrendingUp },
      { name: "Class Rankings", href: "/reports/rankings", icon: Trophy },
      { name: "Overall Champion", href: "/reports/champion", icon: Crown },
      { name: "Payment Report", href: "/reports/payments", icon: Receipt },
      { name: "Payment History", href: "/reports/payment-history", icon: History },
      { name: "Weekly Reports", href: "/reports/weekly", icon: FileText },
      { name: "Quarterly Reports", href: "/reports/quarterly", icon: BarChart3 },
    ],

    viewer: [
      { name: "Member Search", href: "/reports/member-search", icon: Search },
      { name: "Class Search", href: "/reports/class-search", icon: BookOpen },
      { name: "Performance Comparison", href: "/reports/performance", icon: TrendingUp },
      { name: "Class Rankings", href: "/reports/rankings", icon: Trophy },
      { name: "Overall Champion", href: "/reports/champion", icon: Crown },
      { name: "Payment Report", href: "/reports/payments", icon: Receipt },
      { name: "Payment History", href: "/reports/payment-history", icon: History },
      { name: "Weekly Reports", href: "/reports/weekly", icon: FileText },
      { name: "Quarterly Reports", href: "/reports/quarterly", icon: BarChart3 },
      { name: "Financial Reports", href: "/reports/financial", icon: DollarSign },
    ],
  };

  const currentNav = navigation[user?.role] || navigation.viewer;

  return (
    <div className="min-h-screen bg-gray-100 flex flex-col">

      {/* Sidebar */}
      <aside
        className={`fixed top-0 left-0 z-30 h-screen w-64 bg-indigo-800 text-white
        transform transition-transform duration-300
        ${sidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}
        flex flex-col`}
      >
        <div className="flex items-center justify-between p-4 border-b border-indigo-700">
          <h1 className="text-xl font-bold">SS Tracker</h1>
          <button onClick={() => setSidebarOpen(false)} className="lg:hidden">
            <X className="h-6 w-6" />
          </button>
        </div>

        {/* QUARTER SELECTOR */}
        <div className="p-4 bg-indigo-900 border-b border-indigo-700">
          <label className="block text-xs font-medium text-indigo-300 mb-2">
            Current Quarter
          </label>
          {quarters.length > 0 ? (
            <select
              value={selectedQuarter?.id || ''}
              onChange={(e) => handleQuarterChange(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-indigo-600 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 bg-indigo-800 text-white"
            >
              {quarters.map(q => (
                <option key={q.id} value={q.id} className="bg-indigo-800">
                  {selectedQuarter?.id === q.id ? '🔹 ' : ''}{q.name} {q.year}
                </option>
              ))}
            </select>
          ) : (
            <p className="text-xs text-indigo-300 italic">No quarters available</p>
          )}
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto p-4 space-y-2">

          {/* ADMIN SETUP LINKS */}
          {user?.role === "admin" && (
            <>
              <Link
                to="/admin/quarters"
                className={`flex items-center space-x-3 px-4 py-2 rounded-lg transition ${
                  location.pathname === "/admin/quarters"
                    ? "bg-indigo-700"
                    : "text-gray-200 hover:bg-indigo-700"
                }`}
              >
                <Calendar className="h-5 w-5" />
                <span>Quarter Setup</span>
              </Link>

              <Link
                to="/admin/classes"
                className={`flex items-center space-x-3 px-4 py-2 rounded-lg transition ${
                  location.pathname === "/admin/classes"
                    ? "bg-indigo-700"
                    : "text-gray-200 hover:bg-indigo-700"
                }`}
              >
                <Users className="h-5 w-5" />
                <span>Class Setup</span>
              </Link>

              <Link
                to="/admin/members"
                className={`flex items-center space-x-3 px-4 py-2 rounded-lg transition ${
                  location.pathname === "/admin/members"
                    ? "bg-indigo-700"
                    : "text-gray-200 hover:bg-indigo-700"
                }`}
              >
                <Users className="h-5 w-5" />
                <span>Member Management</span>
              </Link>
            </>
          )}

          {/* OTHER NAVIGATION */}
          {currentNav.map((item) => (
            <Link
              key={item.name}
              to={item.href}
              onClick={() => setSidebarOpen(false)}
              className={`flex items-center space-x-3 px-4 py-3 rounded-lg transition ${
                location.pathname === item.href
                  ? "bg-indigo-700"
                  : "hover:bg-indigo-700"
              }`}
            >
              <item.icon className="h-5 w-5" />
              <span className="text-sm font-medium">{item.name}</span>
            </Link>
          ))}

          {/* INSTALL APP BUTTON */}
          {showInstallButton && (
            <button
              onClick={handleInstall}
              className="flex items-center space-x-3 px-4 py-3 rounded-lg bg-green-600 hover:bg-green-700 w-full mt-4"
            >
              <Download className="h-5 w-5" />
              <span>Install App</span>
            </button>
          )}
        </nav>

        {/* USER INFO */}
        <div className="p-4 border-t border-indigo-700 bg-indigo-900">
          <p className="text-xs text-indigo-300">Logged in as</p>
          <p className="font-semibold text-sm">{user?.full_name}</p>

          <button
            onClick={handleLogout}
            className="flex items-center justify-center space-x-2 w-full mt-3 px-4 py-2 bg-indigo-700 rounded-lg hover:bg-indigo-600"
          >
            <LogOut className="h-4 w-4" />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {/* MAIN */}
      <div className="lg:ml-64 flex flex-col min-h-screen">

        {/* HEADER */}
        <header className="bg-white shadow sticky top-0 z-10">
          <div className="flex items-center justify-between px-4 py-4">

            <button onClick={() => setSidebarOpen(true)} className="lg:hidden">
              <Menu className="h-6 w-6 text-gray-700" />
            </button>

            <div>
              <h2 className="text-xl font-semibold text-gray-800">
                Kanyanya SDA Church - Sabbath School Tracker
              </h2>
              {selectedQuarter && (
                <p className="text-sm text-gray-600 mt-1">
                  📅 {selectedQuarter.name} {selectedQuarter.year}
                  {selectedQuarter.is_active && (
                    <span className="ml-2 text-green-600 font-medium">● Active</span>
                  )}
                </p>
              )}
            </div>

            {showInstallButton && (
              <button
                onClick={handleInstall}
                className="hidden md:flex items-center space-x-2 px-3 py-2 bg-green-600 text-white rounded-lg"
              >
                <Download className="h-4 w-4" />
                <span>Install</span>
              </button>
            )}
          </div>
        </header>

        {/* PAGE CONTENT */}
        <main className="flex-1 p-6">
          <Outlet />
        </main>

        {/* FOOTER */}
        <footer className="bg-white border-t py-4">
          <div className="flex items-center justify-between text-sm text-gray-600 px-6">
            <p>© {new Date().getFullYear()} Kanyanya SDA Church</p>
            <div className="flex items-center space-x-1">
              <span>Developed with</span>
              <Heart className="h-4 w-4 text-red-500 fill-current animate-pulse" />
              <span>by</span>
              <span className="font-semibold text-indigo-600">Baliddawa Allan</span>
            </div>
          </div>
        </footer>
      </div>

    </div>
  );
};

export default Layout;