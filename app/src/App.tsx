import { BrowserRouter, Routes, Route } from 'react-router-dom'
import DashboardLayout from './layouts/DashboardLayout'
import AuthGuard from './components/AuthGuard'
import RequirePermission from './components/RouteGuard'
import Dashboard from './pages/Dashboard'
import Login from './pages/Login'
import Profile from './pages/Profile'
import Settings from './pages/Settings'
import { AgentList, AgentCreate, AgentDetail, AgentTest, AgentVersions, AgentMonitor } from './pages/agent'
import { ModelList, ModelProviders, ModelCreate, ModelTest } from './pages/model'
import { PromptList, PromptCreate, PromptVersions } from './pages/prompt'
import { KnowledgeList, KnowledgeCreate, KnowledgeDetail, KnowledgeDocuments, KnowledgeSegments, KnowledgeTest } from './pages/knowledge'
import { ToolList, ToolCreate, ToolDetail } from './pages/tool'
import { ConversationList, ConversationDetail } from './pages/conversation'
import { AnalyticsUsage, AnalyticsCosts, AnalyticsEvaluation } from './pages/analytics'
import { SystemUsers, SystemRoles, SystemPermissions, SystemApiKeys, SystemAudit, SystemAlerts, SystemSettings } from './pages/system'

function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Login Route - Outside DashboardLayout */}
        <Route path="/login" element={<Login />} />
        
        {/* Main App Routes - Inside DashboardLayout, protected by AuthGuard */}
        <Route path="/" element={<AuthGuard><DashboardLayout /></AuthGuard>}>
          <Route index element={<Dashboard />} />
          
          {/* User Routes */}
          <Route path="profile" element={<Profile />} />
          <Route path="settings" element={<Settings />} />
          
          {/* Agent Routes */}
          <Route path="agents" element={<RequirePermission code="agent:list"><AgentList /></RequirePermission>} />
          <Route path="agents/create" element={<RequirePermission code="agent:manage"><AgentCreate /></RequirePermission>} />
          <Route path="agents/:id" element={<RequirePermission code="agent:list"><AgentDetail /></RequirePermission>} />
          <Route path="agents/:id/edit" element={<RequirePermission code="agent:manage"><AgentCreate /></RequirePermission>} />
          <Route path="agents/:id/test" element={<RequirePermission code="agent:manage"><AgentTest /></RequirePermission>} />
          <Route path="agents/:id/versions" element={<RequirePermission code="agent:list"><AgentVersions /></RequirePermission>} />
          <Route path="agents/:id/monitor" element={<RequirePermission code="agent:list"><AgentMonitor /></RequirePermission>} />

          {/* Model Routes */}
          <Route path="models" element={<RequirePermission code="model:list"><ModelList /></RequirePermission>} />
          <Route path="models/create" element={<RequirePermission code="model:manage"><ModelCreate /></RequirePermission>} />
          <Route path="models/:id/edit" element={<RequirePermission code="model:manage"><ModelCreate /></RequirePermission>} />
          <Route path="models/:id/test" element={<RequirePermission code="model:manage"><ModelTest /></RequirePermission>} />
          <Route path="models/providers" element={<RequirePermission code="provider:list"><ModelProviders /></RequirePermission>} />

          {/* Prompt Routes */}
          <Route path="prompts" element={<RequirePermission code="prompt:list"><PromptList /></RequirePermission>} />
          <Route path="prompts/create" element={<RequirePermission code="prompt:manage"><PromptCreate /></RequirePermission>} />
          <Route path="prompts/:id/edit" element={<RequirePermission code="prompt:manage"><PromptCreate /></RequirePermission>} />
          <Route path="prompts/:id/versions" element={<RequirePermission code="prompt:list"><PromptVersions /></RequirePermission>} />

          {/* Knowledge Routes */}
          <Route path="knowledge" element={<RequirePermission code="knowledge:list"><KnowledgeList /></RequirePermission>} />
          <Route path="knowledge/create" element={<RequirePermission code="knowledge:manage"><KnowledgeCreate /></RequirePermission>} />
          <Route path="knowledge/:id" element={<RequirePermission code="knowledge:list"><KnowledgeDetail /></RequirePermission>} />
          <Route path="knowledge/:id/documents" element={<RequirePermission code="knowledge:list"><KnowledgeDocuments /></RequirePermission>} />
          <Route path="knowledge/:id/segments" element={<RequirePermission code="knowledge:list"><KnowledgeSegments /></RequirePermission>} />
          <Route path="knowledge/:id/test" element={<RequirePermission code="knowledge:manage"><KnowledgeTest /></RequirePermission>} />

          {/* Tool Routes */}
          <Route path="tools" element={<RequirePermission code="tool:list"><ToolList /></RequirePermission>} />
          <Route path="tools/create" element={<RequirePermission code="tool:manage"><ToolCreate /></RequirePermission>} />
          <Route path="tools/:id" element={<RequirePermission code="tool:list"><ToolDetail /></RequirePermission>} />
          
          {/* Conversation Routes */}
          <Route path="conversations" element={<ConversationList />} />
          <Route path="conversations/:id" element={<ConversationDetail />} />
          
          {/* Analytics Routes */}
          <Route path="analytics" element={<AnalyticsUsage />} />
          <Route path="analytics/costs" element={<AnalyticsCosts />} />
          <Route path="analytics/evaluation" element={<AnalyticsEvaluation />} />
          
          {/* System Routes — RBAC 授权页按权限码做路由级门禁（直接输入 URL 也拦截） */}
          <Route path="system/users" element={<RequirePermission code="user:list"><SystemUsers /></RequirePermission>} />
          <Route path="system/roles" element={<RequirePermission code="role:list"><SystemRoles /></RequirePermission>} />
          <Route path="system/permissions" element={<RequirePermission code="permission:list"><SystemPermissions /></RequirePermission>} />
          <Route path="system/api-keys" element={<SystemApiKeys />} />
          <Route path="system/audit" element={<SystemAudit />} />
          <Route path="system/alerts" element={<SystemAlerts />} />
          <Route path="system/settings" element={<SystemSettings />} />
          <Route path="*" element={<div className="p-6 text-center text-muted-foreground">页面开发中...</div>} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}

export default App
