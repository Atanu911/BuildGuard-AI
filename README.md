# BuildGuard AI

## AI-Powered 3D Construction Monitoring & Deviation Detection Platform

> "Your Construction Site. Digitally Verified."

BuildGuard AI is an intelligent 3D construction monitoring platform that compares planned BIM building models with actual construction-site 3D scans, identifies geometric deviations, visualizes results in an interactive 3D environment, and generates professional inspection reports.

![BuildGuard AI](https://img.shields.io/badge/BuildGuard-AI-00b4d8?style=for-the-badge&logo=data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IndoaXRlIiBzdHJva2Utd2lkdGg9IjIiPjxwYXRoIGQ9Ik0zIDlsMTAtNiAxMCA2djEybC0xMCA2LTEwLTZ6Ii8+PHBhdGggZD0iTTMgOWwxMCA2IDEwLTYiLz48cGF0aCBkPSJNMTMgMTVsMy0yIDMgMnY2bC0zIDItMy0yeiIgc3Ryb2tlPSIjZmY1MzZiIi8+PC9zdmc+)

---

## ✨ Key Features

- **BIM Ingestion**: Upload and parse IFC, OBJ, STL building models
- **Point Cloud Processing**: Upload and process PLY, PCD, LAS 3D scans
- **Spatial Alignment**: RANSAC + ICP registration between BIM and scan
- **Deviation Detection**: Euclidean, Chamfer, Hausdorff distance analysis
- **3D Visualization**: Interactive Three.js workspace with heatmaps
- **Automated Reports**: PDF/CSV/JSON inspection report generation
- **Historical Monitoring**: Track construction progress over time
- **Real-time Dashboard**: Live project statistics and analytics

## 🏗️ Architecture

```
┌─────────────────────────────────────────────────┐
│                   Frontend                       │
│   React + TypeScript + Three.js + Tailwind CSS  │
├─────────────────────────────────────────────────┤
│                  REST API                        │
│              FastAPI + Uvicorn                   │
├─────────────────────────────────────────────────┤
│              Processing Engine                   │
│    NumPy + SciPy + Trimesh + Scikit-learn       │
├─────────────────────────────────────────────────┤
│                  Database                        │
│           SQLite (dev) / PostgreSQL (prod)       │
└─────────────────────────────────────────────────┘
```

## 🚀 Quick Start

### Prerequisites

- **Node.js** 18+ and npm
- **Python** 3.11+
- **Git**

### 1. Clone the Repository

```bash
git clone <repository-url>
cd BuildGuard(protronics)
```

### 2. Backend Setup

```bash
cd backend

# Create virtual environment
python -m venv venv

# Activate (Windows)
venv\Scripts\activate

# Activate (macOS/Linux)
source venv/bin/activate

# Install dependencies
pip install -r requirements.txt

# Start the backend server
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

The API will be available at `http://localhost:8000`
API docs at `http://localhost:8000/docs`

### 3. Frontend Setup

```bash
cd frontend

# Install dependencies
npm install

# Start development server
npm run dev
```

The frontend will be available at `http://localhost:5173`

### 4. Docker Deployment (Optional)

```bash
docker-compose up --build
```

## 📁 Project Structure

```
BuildGuard(protronics)/
├── backend/
│   ├── app/
│   │   ├── main.py              # FastAPI application
│   │   ├── config.py            # Configuration settings
│   │   ├── database.py          # SQLAlchemy setup
│   │   ├── models/              # Database models
│   │   ├── schemas/             # Pydantic schemas
│   │   ├── routers/             # API endpoints
│   │   ├── services/            # Business logic
│   │   ├── core/                # Security & auth
│   │   └── workers/             # Background processing
│   ├── storage/                 # Uploaded files
│   ├── outputs/                 # Generated reports
│   ├── tests/                   # API tests
│   ├── requirements.txt
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── components/          # Reusable components
│   │   │   ├── layout/          # Sidebar, Topbar, AppLayout
│   │   │   ├── ui/              # Buttons, Cards, Modals
│   │   │   └── three/           # 3D visualization components
│   │   ├── pages/               # Route pages
│   │   ├── stores/              # Zustand state management
│   │   ├── lib/                 # API client, utilities
│   │   ├── App.tsx
│   │   └── main.tsx
│   ├── package.json
│   ├── tailwind.config.js
│   ├── tsconfig.json
│   └── Dockerfile
├── docker-compose.yml
├── .env.example
└── README.md
```

## 🔑 Default Demo Account

After starting the backend, a demo account is created:

- **Email**: admin@buildguard.ai
- **Password**: BuildGuard2024!
- **Role**: Administrator

## 🧪 Running Tests

### Backend Tests
```bash
cd backend
python -m pytest tests/ -v
```

### Frontend Build Check
```bash
cd frontend
npm run build
```

## 🔧 Configuration

Copy `.env.example` to `.env` and configure:

| Variable | Description | Default |
|----------|-------------|---------|
| `JWT_SECRET_KEY` | JWT signing key | (required) |
| `DATABASE_URL` | Database connection | `sqlite:///./buildguard.db` |
| `CORS_ORIGINS` | Allowed origins | `http://localhost:5173` |
| `MAX_UPLOAD_SIZE` | Max file upload size | 10 GB |

## 📊 API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/auth/register` | Register new user |
| POST | `/api/auth/login` | Login |
| GET | `/api/auth/me` | Current user profile |
| GET | `/api/projects` | List projects |
| POST | `/api/projects` | Create project |
| GET | `/api/projects/{id}` | Project details |
| POST | `/api/projects/{id}/bim/upload` | Upload BIM model |
| POST | `/api/projects/{id}/scan/upload` | Upload point cloud |
| POST | `/api/projects/{id}/analysis/start` | Start analysis |
| GET | `/api/projects/{id}/deviations` | List deviations |
| POST | `/api/projects/{id}/reports` | Generate report |
| GET | `/api/dashboard/statistics` | Dashboard stats |

Full API documentation: `http://localhost:8000/docs`

## 🎨 Design System

BuildGuard AI uses a premium dark industrial design language:

- **Background**: Deep navy (#050509, #090B18)
- **Accents**: Cyan (#48C7F2), Electric Blue (#4169F5)
- **Severity**: Green (correct), Yellow (warning), Red (critical), Purple (missing), Grey (uncertain)
- **Style**: Glassmorphism with subtle neon borders

## ⚠️ Important Notes

- Deviation classifications are **demonstration defaults**, not universal engineering standards
- The system **never automatically declares** a structure safe or unsafe
- Synthetic demo data is **clearly labeled** as such
- Tolerance thresholds are **configurable** per project and component type

## 📄 License

Proprietary - Protronics © 2024-2025

---

**BuildGuard AI** — *Your Construction Site. Digitally Verified.*

