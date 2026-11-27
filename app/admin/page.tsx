"use client";

import { useEffect, useState, useMemo, useRef } from "react";
import Image from "next/image";
import DevicesAdmin from "@/components/admin/DevicesAdmin";
import { 
  Lock, 
  Mail, 
  Eye, 
  EyeOff, 
  BarChart3, 
  Package, 
  LogOut, 
  Plus, 
  Trash2, 
  Upload, 
  AlertTriangle, 
  CheckCircle2, 
  Layers,
  Cpu,
  X
} from "lucide-react";


// Types matching Backend schema
interface Product {
  _id: string;
  abbr: string;
  nameVi: string;
  nameEn: string;
  descriptionVi: string;
  descriptionEn: string;
  imgSrc: string;
  gallery: string[];
  tags: string[];
  badge?: string;
  category: "removal" | "coating";
  featured: boolean;
  createdAt: string;
}

interface SummaryItem {
  _id: {
    date: string;
    type: "visit" | "contact_click" | "error";
  };
  count: number;
}

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api";

export default function AdminPage() {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  
  // Auth Form State
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState("");
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Dashboard Data State
  const [products, setProducts] = useState<Product[]>([]);
  const [analytics, setAnalytics] = useState<SummaryItem[]>([]);
  const [activeTab, setActiveTab] = useState<"analytics" | "products" | "devices">("analytics");
  
  // Add Product Form Modal State
  const [showAddModal, setShowAddModal] = useState(false);
  const [formError, setFormError] = useState("");
  const [formSuccess, setFormSuccess] = useState("");
  const [submittingProduct, setSubmittingProduct] = useState(false);

  // Form Fields
  const [abbr, setAbbr] = useState("");
  const [nameVi, setNameVi] = useState("");
  const [nameEn, setNameEn] = useState("");
  const [descVi, setDescVi] = useState("");
  const [descEn, setDescEn] = useState("");
  const [category, setCategory] = useState<"removal" | "coating">("removal");
  const [badge, setBadge] = useState("");
  const [tags, setTags] = useState("");
  const [featured, setFeatured] = useState(false);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [galleryFiles, setGalleryFiles] = useState<File[]>([]);
  
  // File inputs references
  const imageInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  // Initial Auth Check
  useEffect(() => {
    checkAuth();
  }, []);

  // Real-time polling for analytics and products when authenticated (every 10 seconds)
  useEffect(() => {
    if (!isAuthenticated) return;

    const interval = setInterval(() => {
      fetchAnalytics();
      fetchProducts();
    }, 10000);

    return () => clearInterval(interval);
  }, [isAuthenticated]);

  const checkAuth = async () => {
    try {
      // Fetching analytics summary is a protected route. If it succeeds, the user is authenticated.
      const res = await fetch(`${API_BASE_URL}/analytics/summary`, {
        method: "GET",
        credentials: "include"
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          setAnalytics(data.data);
          setIsAuthenticated(true);
          // Fetch products as well
          fetchProducts();
        } else {
          setIsAuthenticated(false);
        }
      } else {
        setIsAuthenticated(false);
      }
    } catch (err) {
      console.error("Auth check failed:", err);
      setIsAuthenticated(false);
    } finally {
      setLoading(false);
    }
  };

  const fetchProducts = async () => {
    try {
      console.log("[Admin Polling] Fetching latest products...");
      const res = await fetch(`${API_BASE_URL}/products`);
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          console.log("[Admin Polling] Products list updated.");
          setProducts(data.data);
        }
      }
    } catch (err) {
      console.error("Error fetching products:", err);
    }
  };

  const fetchAnalytics = async () => {
    try {
      console.log("[Admin Polling] Fetching latest analytics summary...");
      const res = await fetch(`${API_BASE_URL}/analytics/summary`, {
        method: "GET",
        credentials: "include"
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          console.log("[Admin Polling] Analytics updated:", data.data);
          setAnalytics(data.data);
        }
      }
    } catch (err) {
      console.error("Error fetching analytics:", err);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");
    setAuthSubmitting(true);

    try {
      const res = await fetch(`${API_BASE_URL}/auth/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ email, password }),
        credentials: "include"
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setIsAuthenticated(true);
        // Refresh dashboard data
        fetchAnalytics();
        fetchProducts();
      } else {
        setAuthError(data.message || "Invalid credentials. Please try again.");
      }
    } catch (err) {
      setAuthError("Failed to connect to authentication server.");
      console.error("Login request error:", err);
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/auth/logout`, {
        method: "POST",
        credentials: "include"
      });
      if (res.ok) {
        setIsAuthenticated(false);
        setProducts([]);
        setAnalytics([]);
        setEmail("");
        setPassword("");
      }
    } catch (err) {
      console.error("Logout request error:", err);
    }
  };

  const handleDeleteProduct = async (id: string, abbrCode: string) => {
    if (!confirm(`Are you sure you want to delete product ${abbrCode}?`)) {
      return;
    }

    try {
      const res = await fetch(`${API_BASE_URL}/products/${id}`, {
        method: "DELETE",
        credentials: "include"
      });
      const data = await res.json();
      if (res.ok && data.success) {
        // Refresh list
        fetchProducts();
      } else {
        alert(data.message || "Failed to delete product.");
      }
    } catch (err) {
      console.error("Delete product failed:", err);
      alert("Error deleting product.");
    }
  };

  const resetProductForm = () => {
    setAbbr("");
    setNameVi("");
    setNameEn("");
    setDescVi("");
    setDescEn("");
    setCategory("removal");
    setBadge("");
    setTags("");
    setFeatured(false);
    setImageFile(null);
    setGalleryFiles([]);
    setFormError("");
    setFormSuccess("");
    if (imageInputRef.current) imageInputRef.current.value = "";
    if (galleryInputRef.current) galleryInputRef.current.value = "";
  };

  const handleAddProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    setFormSuccess("");

    if (!abbr || !nameVi || !nameEn || !descVi || !descEn) {
      setFormError("Please fill out all required text fields.");
      return;
    }

    if (!imageFile) {
      setFormError("Primary image is required.");
      return;
    }

    setSubmittingProduct(true);

    const formData = new FormData();
    formData.append("abbr", abbr.trim());
    formData.append("nameVi", nameVi.trim());
    formData.append("nameEn", nameEn.trim());
    formData.append("descriptionVi", descVi.trim());
    formData.append("descriptionEn", descEn.trim());
    formData.append("category", category);
    formData.append("badge", badge.trim());
    formData.append("tags", tags.trim());
    formData.append("featured", String(featured));
    formData.append("image", imageFile);
    
    galleryFiles.forEach((file) => {
      formData.append("gallery", file);
    });

    try {
      const res = await fetch(`${API_BASE_URL}/products`, {
        method: "POST",
        body: formData,
        credentials: "include"
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setFormSuccess("Product added successfully!");
        fetchProducts();
        setTimeout(() => {
          setShowAddModal(false);
          resetProductForm();
        }, 1500);
      } else {
        setFormError(data.message || "Failed to create product.");
      }
    } catch (err) {
      console.error("Create product failed:", err);
      setFormError("Server error occurred while adding product.");
    } finally {
      setSubmittingProduct(false);
    }
  };

  // Process data for charts
  const chartData = useMemo(() => {
    const dates = Array.from({ length: 7 }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() - 6 + i);
      return d.toISOString().split("T")[0];
    });

    const parsed = dates.map((date) => {
      const [y, m, d] = date.split('-').map(Number);
      const dateObj = new Date(y, m - 1, d);

      const dayData = {
        date,
        label: dateObj.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
        visit: 0,
        contact_click: 0,
        error: 0
      };

      analytics.forEach((item) => {
        if (item._id.date === date) {
          if (item._id.type === "visit") dayData.visit = item.count;
          if (item._id.type === "contact_click") dayData.contact_click = item.count;
          if (item._id.type === "error") dayData.error = item.count;
        }
      });

      return dayData;
    });

    return parsed;
  }, [analytics]);

  const stats = useMemo(() => {
    let visits = 0;
    let contacts = 0;
    let errors = 0;

    analytics.forEach((item) => {
      if (item._id.type === "visit") visits += item.count;
      if (item._id.type === "contact_click") contacts += item.count;
      if (item._id.type === "error") errors += item.count;
    });

    return { visits, contacts, errors, productsCount: products.length };
  }, [analytics, products]);

  // Loading indicator for checking initial auth
  if (loading) {
    return (
      <div className="min-h-screen bg-[#f3f0e7] flex flex-col items-center justify-center">
        <div className="w-16 h-16 border-4 border-green-600 border-t-transparent rounded-full animate-spin mb-4"></div>
        <p className="text-stone-600 font-medium">Verifying Credentials...</p>
      </div>
    );
  }

  // --- UNAUTHENTICATED: Glassmorphic Login Screen ---
  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-gradient-to-tr from-stone-900 via-green-950 to-stone-900 flex flex-col items-center justify-center p-4 relative overflow-hidden font-sans">
        {/* Decorative background shapes */}
        <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] rounded-full bg-green-800/10 blur-[120px]" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[50%] h-[50%] rounded-full bg-amber-500/5 blur-[120px]" />

        <div className="w-full max-w-md bg-white/5 backdrop-blur-xl border border-white/10 rounded-[2.5rem] p-8 md:p-10 shadow-2xl relative z-10">
          <div className="flex flex-col items-center mb-8">
            <div className="w-16 h-16 bg-gradient-to-br from-green-500 to-green-700 rounded-2xl flex items-center justify-center shadow-lg shadow-green-500/20 mb-4 ring-1 ring-white/20">
              <Lock className="text-white w-8 h-8" />
            </div>
            <h1 className="text-2xl md:text-3xl font-bold text-white tracking-tight">GreenTech Portal</h1>
            <p className="text-[13px] text-stone-400 mt-2 text-center">Administrative Access Only. Please verify your identity.</p>
          </div>

          <form onSubmit={handleLogin} className="space-y-5">
            {authError && (
              <div className="p-4 bg-red-950/40 border border-red-500/30 rounded-2xl flex items-start gap-3">
                <AlertTriangle className="text-red-400 w-5 h-5 flex-shrink-0 mt-0.5" />
                <p className="text-xs text-red-300 leading-relaxed">{authError}</p>
              </div>
            )}

            <div>
              <label className="block text-[12px] font-bold text-stone-400 uppercase tracking-widest mb-2 pl-1">Email Address</label>
              <div className="relative">
                <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-stone-500 w-5 h-5" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-white/5 border border-white/10 focus:border-green-500 focus:bg-white/10 text-white rounded-2xl py-3.5 pl-12 pr-4 text-[14px] outline-none transition-all placeholder-stone-600 focus:ring-1 focus:ring-green-500/30"
                  placeholder="admin@greentech.com"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-[12px] font-bold text-stone-400 uppercase tracking-widest mb-2 pl-1">Password</label>
              <div className="relative">
                <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-stone-500 w-5 h-5" />
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-white/5 border border-white/10 focus:border-green-500 focus:bg-white/10 text-white rounded-2xl py-3.5 pl-12 pr-12 text-[14px] outline-none transition-all placeholder-stone-600 focus:ring-1 focus:ring-green-500/30"
                  placeholder="••••••••"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-stone-500 hover:text-stone-300 transition-colors"
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={authSubmitting}
              className="w-full bg-gradient-to-r from-green-600 to-green-700 hover:from-green-500 hover:to-green-600 text-white font-semibold py-4 rounded-2xl transition-all shadow-lg shadow-green-600/20 active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none mt-2 flex items-center justify-center gap-2 cursor-pointer"
            >
              {authSubmitting ? (
                <>
                  <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                  <span>Signing In...</span>
                </>
              ) : (
                <span>Verify & Sign In</span>
              )}
            </button>
          </form>
          
          <div className="mt-8 text-center">
            <a href="/" className="text-xs text-green-400 hover:underline tracking-wide">← Return to Public Site</a>
          </div>
        </div>
      </div>
    );
  }

  // --- AUTHENTICATED: Administration Dashboard ---
  return (
    <div className="min-h-screen bg-[#f7f5ef] font-sans flex">
      {/* Sidebar */}
      <aside className="w-64 bg-stone-900 border-r border-stone-800 flex flex-col justify-between p-6 flex-shrink-0 text-stone-300">
        <div>
          {/* Brand Logo */}
          <div className="flex items-center gap-3 mb-10 pl-2">
            <div className="w-9 h-9 bg-green-600 rounded-lg flex items-center justify-center">
              <Layers className="text-white w-5 h-5" />
            </div>
            <div>
              <span className="text-[17px] font-bold text-white tracking-tight">GreenTech</span>
              <span className="block text-[10px] text-green-400 font-bold uppercase tracking-widest">Admin Panel</span>
            </div>
          </div>

          {/* Navigation Links */}
          <nav className="space-y-1.5">
            <button
              onClick={() => setActiveTab("analytics")}
              className={`w-full flex items-center gap-3.5 px-4 py-3.5 rounded-xl text-[14px] font-semibold transition-all cursor-pointer ${
                activeTab === "analytics"
                  ? "bg-green-600 text-white shadow-md shadow-green-600/10"
                  : "hover:bg-stone-800 text-stone-400 hover:text-white"
              }`}
            >
              <BarChart3 className="w-5 h-5" />
              Analytics Dashboard
            </button>

            <button
              onClick={() => setActiveTab("products")}
              className={`w-full flex items-center gap-3.5 px-4 py-3.5 rounded-xl text-[14px] font-semibold transition-all cursor-pointer ${
                activeTab === "products"
                  ? "bg-green-600 text-white shadow-md shadow-green-600/10"
                  : "hover:bg-stone-800 text-stone-400 hover:text-white"
              }`}
            >
              <Package className="w-5 h-5" />
              Product Catalog
            </button>

            <button
              onClick={() => setActiveTab("devices")}
              className={`w-full flex items-center gap-3.5 px-4 py-3.5 rounded-xl text-[14px] font-semibold transition-all cursor-pointer ${
                activeTab === "devices"
                  ? "bg-green-600 text-white shadow-md shadow-green-600/10"
                  : "hover:bg-stone-800 text-stone-400 hover:text-white"
              }`}
            >
              <Cpu className="w-5 h-5" />
              Thiết bị
            </button>
          </nav>
        </div>

        {/* Footer/Logout */}
        <div className="border-t border-stone-800 pt-6">
          <div className="flex items-center gap-3 mb-5 pl-2">
            <div className="w-8 h-8 rounded-full bg-stone-800 flex items-center justify-center text-xs font-bold text-green-400">
              AD
            </div>
            <div>
              <span className="block text-[13px] font-semibold text-white">Administrator</span>
              <span className="block text-[10px] text-stone-500">admin@gtsol.vn</span>
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-4 py-3.5 rounded-xl hover:bg-red-950/40 border border-transparent hover:border-red-900/30 text-[14px] font-medium text-stone-400 hover:text-red-400 transition-all cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col min-w-0 overflow-y-auto">
        {/* Header */}
        <header className="h-20 bg-white border-b border-stone-200/80 px-8 flex items-center justify-between flex-shrink-0">
          <div>
            <h1 className="text-xl font-bold text-stone-800">
              {activeTab === "analytics" ? "Web Analytics Summary" : activeTab === "devices" ? "Quản lý thiết bị" : "Manage Product Catalog"}
            </h1>
            <p className="text-xs text-stone-400 mt-0.5">
              {activeTab === "analytics" ? "Tracking page visits and key metrics for the past 7 days" : activeTab === "devices" ? "Thêm, sửa, xóa thiết bị và danh mục thiết bị" : "Create, view, and delete eco-friendly solar products"}
            </p>
          </div>
          <div className="flex items-center gap-4">
            <a
              href="/"
              target="_blank"
              className="text-xs font-bold text-green-600 bg-green-50 border border-green-200 hover:bg-green-100/70 px-4 py-2 rounded-full transition-all"
            >
              View Public Website ↗
            </a>
          </div>
        </header>

        {/* Stats Grid */}
        <div className="p-8 pb-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {/* Stat Item: Page Views */}
            <div className="bg-white border border-stone-200/60 rounded-3xl p-6 flex items-center gap-4 shadow-sm hover:shadow-md transition-shadow">
              <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center">
                <BarChart3 className="w-6 h-6" />
              </div>
              <div>
                <span className="block text-xs text-stone-400 font-semibold uppercase tracking-wider">Page Views</span>
                <span className="block text-2xl font-black text-stone-800 mt-1">{stats.visits}</span>
              </div>
            </div>

            {/* Stat Item: Inquiries */}
            <div className="bg-white border border-stone-200/60 rounded-3xl p-6 flex items-center gap-4 shadow-sm hover:shadow-md transition-shadow">
              <div className="w-12 h-12 rounded-2xl bg-green-50 text-green-600 flex items-center justify-center">
                <Mail className="w-6 h-6" />
              </div>
              <div>
                <span className="block text-xs text-stone-400 font-semibold uppercase tracking-wider">Inquiry Clicks</span>
                <span className="block text-2xl font-black text-stone-800 mt-1">{stats.contacts}</span>
              </div>
            </div>

            {/* Stat Item: Error Events */}
            <div className="bg-white border border-stone-200/60 rounded-3xl p-6 flex items-center gap-4 shadow-sm hover:shadow-md transition-shadow">
              <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <span className="block text-xs text-stone-400 font-semibold uppercase tracking-wider">Errors Caught</span>
                <span className="block text-2xl font-black text-stone-800 mt-1">{stats.errors}</span>
              </div>
            </div>

            {/* Stat Item: Catalog Size */}
            <div className="bg-white border border-stone-200/60 rounded-3xl p-6 flex items-center gap-4 shadow-sm hover:shadow-md transition-shadow">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center">
                <Package className="w-6 h-6" />
              </div>
              <div>
                <span className="block text-xs text-stone-400 font-semibold uppercase tracking-wider">Active Products</span>
                <span className="block text-2xl font-black text-stone-800 mt-1">{stats.productsCount}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Tab Content */}
        <div className="p-8 pt-4 flex-1">
          {activeTab === "devices" ? (
            <DevicesAdmin />
          ) : activeTab === "analytics" ? (
            /* --- Tab Content: Analytics Dashboard (Custom SVG Charts) --- */
            <div className="space-y-6">
              {/* Line & Area Chart for views & clicks */}
              <div className="bg-white border border-stone-200/60 rounded-3xl p-6 shadow-sm">
                <div className="flex items-center justify-between mb-8">
                  <div>
                    <h3 className="text-[16px] font-bold text-stone-800">Traffic & Conversion Trends</h3>
                    <p className="text-xs text-stone-400 mt-0.5">Visits and inquiry button interactions over the past week</p>
                  </div>
                  <div className="flex items-center gap-4 text-xs font-semibold">
                    <span className="flex items-center gap-1.5 text-blue-600">
                      <span className="w-3 h-3 bg-blue-600 rounded-full inline-block"></span>
                      Page Views
                    </span>
                    <span className="flex items-center gap-1.5 text-green-600">
                      <span className="w-3 h-3 bg-green-600 rounded-full inline-block"></span>
                      Inquiry Clicks
                    </span>
                  </div>
                </div>

                {/* Custom SVG Line Chart */}
                <div className="w-full aspect-[21/9] min-h-[260px] relative">
                  <svg className="w-full h-full overflow-visible" viewBox="0 0 700 280">
                    {/* Y-Axis Grid Lines */}
                    {[0, 1, 2, 3, 4].map((gridIndex) => {
                      const y = 40 + gridIndex * 45;
                      return (
                        <g key={gridIndex}>
                          <line x1="50" y1={y} x2="650" y2={y} stroke="#f0ede5" strokeWidth="1" strokeDasharray="4 4" />
                        </g>
                      );
                    })}

                    {/* Plot coordinates */}
                    {(() => {
                      const maxVal = Math.max(...chartData.map((d) => Math.max(d.visit, d.contact_click)), 5);
                      
                      const pointsVisit = chartData.map((d, index) => {
                        const x = 50 + index * 100;
                        const y = 220 - (d.visit / maxVal) * 160;
                        return { x, y, value: d.visit, label: d.label };
                      });

                      const pointsContact = chartData.map((d, index) => {
                        const x = 50 + index * 100;
                        const y = 220 - (d.contact_click / maxVal) * 160;
                        return { x, y, value: d.contact_click, label: d.label };
                      });

                      // SVGs polyline strings
                      const polylineVisit = pointsVisit.map((p) => `${p.x},${p.y}`).join(" ");
                      const polylineContact = pointsContact.map((p) => `${p.x},${p.y}`).join(" ");

                      // Gradient filled area paths
                      const pathVisitFill = `M 50,220 ${pointsVisit.map((p) => `L ${p.x},${p.y}`).join(" ")} L 650,220 Z`;
                      const pathContactFill = `M 50,220 ${pointsContact.map((p) => `L ${p.x},${p.y}`).join(" ")} L 650,220 Z`;

                      return (
                        <>
                          <defs>
                            <linearGradient id="visitGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.12" />
                              <stop offset="100%" stopColor="#3b82f6" stopOpacity="0.00" />
                            </linearGradient>
                            <linearGradient id="contactGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#10b981" stopOpacity="0.12" />
                              <stop offset="100%" stopColor="#10b981" stopOpacity="0.00" />
                            </linearGradient>
                          </defs>

                          {/* Gradient Areas */}
                          <path d={pathVisitFill} fill="url(#visitGrad)" />
                          <path d={pathContactFill} fill="url(#contactGrad)" />

                          {/* Lines */}
                          <polyline fill="none" stroke="#2563eb" strokeWidth="3" points={polylineVisit} strokeLinecap="round" strokeLinejoin="round" />
                          <polyline fill="none" stroke="#059669" strokeWidth="3" points={polylineContact} strokeLinecap="round" strokeLinejoin="round" />

                          {/* Data points for Views */}
                          {pointsVisit.map((p, i) => (
                            <g key={`v-${i}`} className="group/dot cursor-pointer">
                              <circle cx={p.x} cy={p.y} r="5" fill="#ffffff" stroke="#2563eb" strokeWidth="3" />
                              <circle cx={p.x} cy={p.y} r="8" fill="#2563eb" fillOpacity="0" className="hover:fill-opacity-10 transition-all" />
                              {/* Simple SVG Tooltip */}
                              <rect x={p.x - 25} y={p.y - 32} width="50" height="20" rx="4" fill="#1e293b" className="opacity-0 group-hover/dot:opacity-100 transition-opacity" />
                              <text x={p.x} y={p.y - 18} fill="#ffffff" fontSize="10" fontWeight="bold" textAnchor="middle" className="opacity-0 group-hover/dot:opacity-100 transition-opacity">
                                {p.value}
                              </text>
                            </g>
                          ))}

                          {/* Data points for Contacts */}
                          {pointsContact.map((p, i) => (
                            <g key={`c-${i}`} className="group/dot cursor-pointer">
                              <circle cx={p.x} cy={p.y} r="5" fill="#ffffff" stroke="#059669" strokeWidth="3" />
                              <circle cx={p.x} cy={p.y} r="8" fill="#059669" fillOpacity="0" className="hover:fill-opacity-10 transition-all" />
                              {/* Simple SVG Tooltip */}
                              <rect x={p.x - 25} y={p.y - 32} width="50" height="20" rx="4" fill="#1e293b" className="opacity-0 group-hover/dot:opacity-100 transition-opacity" />
                              <text x={p.x} y={p.y - 18} fill="#ffffff" fontSize="10" fontWeight="bold" textAnchor="middle" className="opacity-0 group-hover/dot:opacity-100 transition-opacity">
                                {p.value}
                              </text>
                            </g>
                          ))}

                          {/* X-Axis labels */}
                          {pointsVisit.map((p, i) => (
                            <text key={`l-${i}`} x={p.x} y="245" fill="#78716c" fontSize="11" fontWeight="bold" textAnchor="middle">
                              {p.label}
                            </text>
                          ))}

                          {/* Y-Axis labels (based on maxVal) */}
                          {[0, 1, 2, 3, 4].map((gridIndex) => {
                            const val = Math.round(maxVal - (gridIndex * maxVal) / 4);
                            const y = 44 + gridIndex * 45;
                            return (
                              <text key={`y-label-${gridIndex}`} x="25" y={y} fill="#78716c" fontSize="10" fontWeight="bold" textAnchor="middle">
                                {val}
                              </text>
                            );
                          })}
                        </>
                      );
                    })()}
                  </svg>
                </div>
              </div>

              {/* Bar Chart for Errors */}
              <div className="bg-white border border-stone-200/60 rounded-3xl p-6 shadow-sm">
                <div className="flex items-center justify-between mb-8">
                  <div>
                    <h3 className="text-[16px] font-bold text-stone-800">System Error Occurrences</h3>
                    <p className="text-xs text-stone-400 mt-0.5">Logged server-side error events over the last 7 days</p>
                  </div>
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-red-600">
                    <span className="w-3 h-3 bg-red-500 rounded-full inline-block"></span>
                    Failures / Crashes
                  </span>
                </div>

                {/* Custom SVG Bar Chart */}
                <div className="w-full aspect-[21/9] min-h-[220px] relative">
                  <svg className="w-full h-full overflow-visible" viewBox="0 0 700 240">
                    {/* Y-Axis Grid Lines */}
                    {[0, 1, 2, 3, 4].map((gridIndex) => {
                      const y = 30 + gridIndex * 40;
                      return (
                        <g key={gridIndex}>
                          <line x1="50" y1={y} x2="650" y2={y} stroke="#f0ede5" strokeWidth="1" strokeDasharray="4 4" />
                        </g>
                      );
                    })}

                    {/* Render Columns */}
                    {(() => {
                      const maxVal = Math.max(...chartData.map((d) => d.error), 4);
                      const columns = chartData.map((d, index) => {
                        const x = 50 + index * 100;
                        const colHeight = (d.error / maxVal) * 140;
                        const y = 190 - colHeight;
                        return { x, y, colHeight, value: d.error, label: d.label };
                      });

                      return (
                        <>
                          {columns.map((col, i) => (
                            <g key={`bar-${i}`} className="group/bar cursor-pointer">
                              {/* Background highlight hover bar */}
                              <rect x={col.x - 20} y="30" width="40" height="160" fill="#f7f5ef" fillOpacity="0" className="hover:fill-opacity-40 transition-all rounded-lg" />
                              
                              {/* Main Bar */}
                              <rect
                                x={col.x - 12}
                                y={col.y}
                                width="24"
                                height={Math.max(col.colHeight, 2)} // ensure at least a sliver is visible
                                rx="6"
                                fill={col.value > 0 ? "#dc2626" : "#e7e5e4"}
                                className="transition-all duration-300 group-hover/bar:fill-red-500"
                              />

                              {/* Value Label above bar */}
                              {col.value > 0 && (
                                <text x={col.x} y={col.y - 8} fill="#b91c1c" fontSize="10" fontWeight="bold" textAnchor="middle">
                                  {col.value}
                                </text>
                              )}

                              {/* X Axis Label */}
                              <text x={col.x} y="215" fill="#78716c" fontSize="11" fontWeight="bold" textAnchor="middle">
                                {col.label}
                              </text>
                            </g>
                          ))}

                          {/* Y-Axis values */}
                          {[0, 1, 2, 3, 4].map((gridIndex) => {
                            const val = Math.round(maxVal - (gridIndex * maxVal) / 4);
                            const y = 34 + gridIndex * 40;
                            return (
                              <text key={`y-label-err-${gridIndex}`} x="25" y={y} fill="#78716c" fontSize="10" fontWeight="bold" textAnchor="middle">
                                {val}
                              </text>
                            );
                          })}
                        </>
                      );
                    })()}
                  </svg>
                </div>
              </div>
            </div>
          ) : (
            /* --- Tab Content: Products Manager --- */
            <div className="bg-white border border-stone-200/60 rounded-3xl shadow-sm overflow-hidden flex flex-col">
              {/* Section Header */}
              <div className="p-6 border-b border-stone-200/60 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div>
                  <h3 className="text-[16px] font-bold text-stone-800">Live Catalog Database</h3>
                  <p className="text-xs text-stone-400 mt-0.5">List of all active solar products from MongoDB</p>
                </div>
                <button
                  onClick={() => {
                    resetProductForm();
                    setShowAddModal(true);
                  }}
                  className="bg-green-600 hover:bg-green-700 text-white font-semibold text-xs px-5 py-3 rounded-full transition-all flex items-center gap-1.5 shadow-md shadow-green-600/10 cursor-pointer active:scale-95"
                >
                  <Plus className="w-4 h-4" />
                  Add New Product
                </button>
              </div>

              {/* Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-stone-50/70 border-b border-stone-200/50 text-[11px] font-bold text-stone-400 uppercase tracking-widest">
                      <th className="py-4 px-6">Product</th>
                      <th className="py-4 px-6">Name (EN / VI)</th>
                      <th className="py-4 px-6">Category</th>
                      <th className="py-4 px-6">Tags</th>
                      <th className="py-4 px-6 text-center">Status</th>
                      <th className="py-4 px-6 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 text-[13px] text-stone-600">
                    {products.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-12 text-center text-stone-400 font-medium">
                          <Package className="w-10 h-10 mx-auto text-stone-300 mb-3" />
                          No products found in database. Seed or create one!
                        </td>
                      </tr>
                    ) : (
                      products.map((product) => (
                        <tr key={product._id} className="hover:bg-stone-50/50 transition-colors">
                          <td className="py-4 px-6 font-medium">
                            <div className="flex items-center gap-3">
                              <div className="relative w-12 h-12 rounded-xl bg-stone-100 border border-stone-200/50 flex-shrink-0 flex items-center justify-center p-1.5 overflow-hidden">
                                {product.imgSrc ? (
                                  <Image
                                    src={product.imgSrc}
                                    alt={product.abbr}
                                    fill
                                    className="object-contain p-1"
                                    sizes="48px"
                                  />
                                ) : (
                                  <Package className="w-5 h-5 text-stone-400" />
                                )}
                              </div>
                              <div>
                                <span className="block font-black text-green-600 text-xs tracking-wide uppercase">{product.abbr}</span>
                                {product.badge && (
                                  <span className="inline-block bg-amber-500 text-white text-[9px] font-bold px-1.5 py-0.5 rounded-full mt-1.5">
                                    {product.badge}
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="py-4 px-6">
                            <span className="block font-bold text-stone-800">{product.nameEn}</span>
                            <span className="block text-[11px] text-stone-400 mt-0.5 italic">{product.nameVi}</span>
                          </td>
                          <td className="py-4 px-6">
                            <span className={`inline-block text-[10px] font-bold px-2.5 py-1 rounded-full uppercase tracking-wider ${
                              product.category === "removal" 
                                ? "bg-blue-50 text-blue-700" 
                                : "bg-teal-50 text-teal-700"
                            }`}>
                              {product.category === "removal" ? "Cleaner" : "Shield Coating"}
                            </span>
                          </td>
                          <td className="py-4 px-6 max-w-xs">
                            <div className="flex flex-wrap gap-1">
                              {product.tags && product.tags.map((tag, idx) => (
                                <span key={idx} className="bg-stone-100 text-stone-500 text-[10px] px-2 py-0.5 rounded">
                                  {tag}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="py-4 px-6 text-center">
                            <span className={`inline-flex items-center gap-1 text-[11px] font-bold ${
                              product.featured ? "text-green-600" : "text-stone-400"
                            }`}>
                              <span className={`w-2 h-2 rounded-full ${
                                product.featured ? "bg-green-600 animate-pulse" : "bg-stone-300"
                              }`} />
                              {product.featured ? "Featured" : "Standard"}
                            </span>
                          </td>
                          <td className="py-4 px-6 text-center">
                            <button
                              onClick={() => handleDeleteProduct(product._id, product.abbr)}
                              className="text-red-500 hover:text-red-700 hover:bg-red-50 p-2.5 rounded-full transition-all cursor-pointer inline-flex items-center justify-center"
                              title="Delete Product"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* --- ADD PRODUCT MODAL DIALOG --- */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-stone-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white border border-stone-200 rounded-[2rem] w-full max-w-2xl overflow-hidden shadow-2xl animate-in fade-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="bg-stone-50 px-8 py-5 border-b border-stone-200/60 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-stone-800">Add Product Form</h3>
                <p className="text-xs text-stone-400 mt-0.5">Upload images and describe specifications</p>
              </div>
              <button
                onClick={() => setShowAddModal(false)}
                className="text-stone-400 hover:text-stone-600 p-1.5 rounded-full hover:bg-stone-200/50 transition-all cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body / Form */}
            <form onSubmit={handleAddProduct} className="p-8 space-y-5">
              {formError && (
                <div className="p-4 bg-red-50 border border-red-200 text-red-700 rounded-2xl flex items-start gap-3 text-xs">
                  <AlertTriangle className="w-5 h-5 flex-shrink-0 mt-0.5 text-red-600" />
                  <div>
                    <span className="font-bold block mb-0.5">Validation Error</span>
                    {formError}
                  </div>
                </div>
              )}

              {formSuccess && (
                <div className="p-4 bg-green-50 border border-green-200 text-green-700 rounded-2xl flex items-start gap-3 text-xs">
                  <CheckCircle2 className="w-5 h-5 flex-shrink-0 mt-0.5 text-green-600" />
                  <div>
                    <span className="font-bold block mb-0.5">Success</span>
                    {formSuccess}
                  </div>
                </div>
              )}

              {/* Grid 2 Columns */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Abbreviation (Unique key) */}
                <div>
                  <label className="block text-[11px] font-bold text-stone-500 uppercase tracking-wider mb-1.5 pl-0.5">
                    Product Code / Abbreviation <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={abbr}
                    onChange={(e) => setAbbr(e.target.value)}
                    placeholder="e.g. SWP, ASA, GRT"
                    className="w-full bg-stone-50 border border-stone-200 focus:border-green-600 focus:bg-white text-stone-800 rounded-xl py-2.5 px-4 text-xs outline-none transition-all placeholder-stone-400"
                    required
                  />
                </div>

                {/* Category */}
                <div>
                  <label className="block text-[11px] font-bold text-stone-500 uppercase tracking-wider mb-1.5 pl-0.5">
                    Product Category <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as "removal" | "coating")}
                    className="w-full bg-stone-50 border border-stone-200 focus:border-green-600 focus:bg-white text-stone-800 rounded-xl py-2.5 px-4 text-xs outline-none transition-all"
                    required
                  >
                    <option value="removal">Removal / Cleaner Agent</option>
                    <option value="coating">Protective Shield Coating</option>
                  </select>
                </div>
              </div>

              {/* Dual Names */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold text-stone-500 uppercase tracking-wider mb-1.5 pl-0.5">
                    Name (English) <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={nameEn}
                    onChange={(e) => setNameEn(e.target.value)}
                    placeholder="e.g. Solar Wash Protect"
                    className="w-full bg-stone-50 border border-stone-200 focus:border-green-600 focus:bg-white text-stone-800 rounded-xl py-2.5 px-4 text-xs outline-none transition-all placeholder-stone-400"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-stone-500 uppercase tracking-wider mb-1.5 pl-0.5">
                    Name (Vietnamese) <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={nameVi}
                    onChange={(e) => setNameVi(e.target.value)}
                    placeholder="e.g. Solar Wash Protect (Việt hóa)"
                    className="w-full bg-stone-50 border border-stone-200 focus:border-green-600 focus:bg-white text-stone-800 rounded-xl py-2.5 px-4 text-xs outline-none transition-all placeholder-stone-400"
                    required
                  />
                </div>
              </div>

              {/* Dual Descriptions */}
              <div>
                <label className="block text-[11px] font-bold text-stone-500 uppercase tracking-wider mb-1.5 pl-0.5">
                  Description (English) <span className="text-red-500">*</span>
                </label>
                <textarea
                  rows={2}
                  value={descEn}
                  onChange={(e) => setDescEn(e.target.value)}
                  placeholder="Describe properties, certificates, application instructions in English..."
                  className="w-full bg-stone-50 border border-stone-200 focus:border-green-600 focus:bg-white text-stone-800 rounded-xl py-2.5 px-4 text-xs outline-none transition-all placeholder-stone-400 resize-none"
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-stone-500 uppercase tracking-wider mb-1.5 pl-0.5">
                  Description (Vietnamese) <span className="text-red-500">*</span>
                </label>
                <textarea
                  rows={2}
                  value={descVi}
                  onChange={(e) => setDescVi(e.target.value)}
                  placeholder="Mô tả công dụng, tính chất vật lý hóa học bằng tiếng Việt..."
                  className="w-full bg-stone-50 border border-stone-200 focus:border-green-600 focus:bg-white text-stone-800 rounded-xl py-2.5 px-4 text-xs outline-none transition-all placeholder-stone-400 resize-none"
                  required
                />
              </div>

              {/* Optional Badges, Tags, Featured Toggle */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
                {/* Badge */}
                <div>
                  <label className="block text-[11px] font-bold text-stone-500 uppercase tracking-wider mb-1.5 pl-0.5">
                    Badge / Accent Text
                  </label>
                  <input
                    type="text"
                    value={badge}
                    onChange={(e) => setBadge(e.target.value)}
                    placeholder="e.g. BESTSELLER, HOT, NEW"
                    className="w-full bg-stone-50 border border-stone-200 focus:border-green-600 focus:bg-white text-stone-800 rounded-xl py-2.5 px-4 text-xs outline-none transition-all placeholder-stone-400"
                  />
                </div>

                {/* Tags (comma separated) */}
                <div>
                  <label className="block text-[11px] font-bold text-stone-500 uppercase tracking-wider mb-1.5 pl-0.5">
                    Search Tags (Comma separated)
                  </label>
                  <input
                    type="text"
                    value={tags}
                    onChange={(e) => setTags(e.target.value)}
                    placeholder="e.g. ANTISTATIC, TÜV, ECO"
                    className="w-full bg-stone-50 border border-stone-200 focus:border-green-600 focus:bg-white text-stone-800 rounded-xl py-2.5 px-4 text-xs outline-none transition-all placeholder-stone-400"
                  />
                </div>

                {/* Featured */}
                <div className="flex items-center h-11 pl-2">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={featured}
                      onChange={(e) => setFeatured(e.target.checked)}
                      className="w-4 h-4 text-green-600 bg-stone-50 border border-stone-200 rounded focus:ring-green-500 focus:ring-1 cursor-pointer"
                    />
                    <span className="text-xs font-bold text-stone-600 uppercase tracking-wide">Featured Product</span>
                  </label>
                </div>
              </div>

              {/* Upload Section */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-2">
                {/* Primary Image File Input */}
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold text-stone-500 uppercase tracking-wider pl-0.5">
                    Primary Cover Image <span className="text-red-500">*</span>
                  </label>
                  <div className="border-2 border-dashed border-stone-200 rounded-2xl p-4 hover:border-green-500/50 hover:bg-green-50/10 transition-all flex flex-col items-center justify-center text-center relative min-h-[110px]">
                    <input
                      type="file"
                      ref={imageInputRef}
                      onChange={(e) => {
                        if (e.target.files && e.target.files[0]) {
                          setImageFile(e.target.files[0]);
                        }
                      }}
                      accept="image/*"
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                      required
                    />
                    <Upload className="w-5 h-5 text-stone-400 mb-1.5" />
                    {imageFile ? (
                      <div>
                        <span className="block text-xs font-bold text-green-600 truncate max-w-[200px]">{imageFile.name}</span>
                        <span className="block text-[10px] text-stone-400 font-medium">Click/drag to replace</span>
                      </div>
                    ) : (
                      <div>
                        <span className="block text-xs font-semibold text-stone-600">Choose primary photo</span>
                        <span className="block text-[9px] text-stone-400 font-semibold mt-0.5">Max size: 5MB</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Gallery Files Input */}
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold text-stone-500 uppercase tracking-wider pl-0.5">
                    Product Gallery (Max 5 photos)
                  </label>
                  <div className="border-2 border-dashed border-stone-200 rounded-2xl p-4 hover:border-green-500/50 hover:bg-green-50/10 transition-all flex flex-col items-center justify-center text-center relative min-h-[110px]">
                    <input
                      type="file"
                      ref={galleryInputRef}
                      onChange={(e) => {
                        if (e.target.files) {
                          setGalleryFiles(Array.from(e.target.files));
                        }
                      }}
                      accept="image/*"
                      multiple
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    />
                    <Upload className="w-5 h-5 text-stone-400 mb-1.5" />
                    {galleryFiles.length > 0 ? (
                      <div>
                        <span className="block text-xs font-bold text-green-600">{galleryFiles.length} file(s) selected</span>
                        <span className="block text-[10px] text-stone-400 font-medium">Click/drag to replace</span>
                      </div>
                    ) : (
                      <div>
                        <span className="block text-xs font-semibold text-stone-600">Select gallery photos</span>
                        <span className="block text-[9px] text-stone-400 font-semibold mt-0.5">Up to 5 images</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Form Actions Footer */}
              <div className="pt-4 border-t border-stone-200/60 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-5 py-3 border border-stone-200 hover:bg-stone-50 text-stone-600 font-bold text-xs rounded-full transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingProduct}
                  className="bg-green-600 hover:bg-green-700 text-white font-bold text-xs px-6 py-3 rounded-full transition-all shadow-md shadow-green-600/10 disabled:opacity-50 disabled:pointer-events-none cursor-pointer flex items-center gap-1.5"
                >
                  {submittingProduct ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                      <span>Creating...</span>
                    </>
                  ) : (
                    <span>Create Product</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
