// 对话日志类型：与 mock 数据（services/mock/data/conversations.ts）及页面（pages/conversation/*）的实际字段一致。

export interface Conversation {
  id: string
  agentId: string
  agentName: string
  userId: string
  userName: string
  status: 'active' | 'completed' | 'failed'
  turnCount: number
  tokenUsage: number
  cost: number
  duration: number
  satisfaction?: number
  startedAt: string
  endedAt?: string
  tags?: string[]
  errorMessage?: string
}

export interface ConversationDetail extends Conversation {
  turns: ConversationTurn[]
  annotation?: ConversationAnnotation
}

export interface ConversationTurn {
  id: string
  conversationId: string
  role: 'user' | 'assistant'
  content: string
  timestamp: string
  tokenCount?: number
  toolCalls?: ToolCall[]
  trace?: TurnTrace
}

export interface ToolCall {
  toolId?: string
  toolName: string
  input: Record<string, unknown>
  output: Record<string, unknown>
  duration: number
  status: 'success' | 'failed'
}

export interface TurnTrace {
  steps: TraceStep[]
  inputTokens: number
  outputTokens: number
  totalDuration: number
  model: string
}

export interface TraceStep {
  id: string
  turnId: string
  type: 'llm' | 'tool' | 'retrieval' | 'receive' | 'prompt_build' | 'llm_call' | 'response' | 'tool_call'
  name: string
  input: unknown
  output: unknown
  startTime: string
  endTime: string
  duration: number
  tokenUsage?: { prompt: number; completion: number; total: number }
  status: 'success' | 'failed'
  metadata?: Record<string, unknown>
  detail?: Record<string, unknown>
}

export interface ConversationAnnotation {
  rating: number
  tags: string[]
  notes: string
  annotatedBy: string
  annotatedAt: string
}
