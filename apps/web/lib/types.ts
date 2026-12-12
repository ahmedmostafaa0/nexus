export type Role = 'OWNER' | 'ADMIN' | 'MANAGER' | 'MEMBER' | 'VIEWER';
export type TaskStatus = 'BACKLOG' | 'TODO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'DONE';
export type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
export type ProjectStatus = 'PLANNING' | 'ACTIVE' | 'ON_HOLD' | 'COMPLETED' | 'ARCHIVED';

export interface User {
  id: string; email: string; name: string; avatarUrl?: string | null;
  bio?: string | null; timezone?: string; emailVerified?: boolean;
  notificationPrefs?: string; createdAt?: string;
}

export interface Workspace {
  id: string; name: string; slug: string; description?: string | null; color?: string | null;
  ownerId: string; role: Role; createdAt: string;
  subscription?: { plan: string; status: string } | null;
}

export interface Member {
  id: string; workspaceId: string; userId: string; role: Role; createdAt: string;
  user: { id: string; email: string; name: string; avatarUrl?: string | null; lastSeenAt?: string | null };
}

export interface Label { id: string; workspaceId: string; name: string; color: string }

export interface Project {
  id: string; workspaceId: string; name: string; description?: string | null; key: string;
  color: string; coverUrl?: string | null; status: ProjectStatus; priority: TaskPriority;
  startDate?: string | null; deadline?: string | null; archivedAt?: string | null;
  progress?: number; taskCounts?: { total: number; done: number };
  createdAt: string; updatedAt: string;
}

export interface Subtask { id: string; taskId: string; title: string; done: boolean; position: number }

export interface Task {
  id: string; projectId: string; workspaceId: string; title: string; description?: string | null;
  status: TaskStatus; priority: TaskPriority; startDate?: string | null; dueDate?: string | null;
  position: number; archivedAt?: string | null; completedAt?: string | null;
  createdAt: string; updatedAt: string;
  assignees?: { id: string; name: string; email: string; avatarUrl?: string | null }[];
  labels?: Label[];
  subtasks?: Subtask[];
  dependencies?: { dependsOn: { id: string; title: string; status: TaskStatus } }[];
  _count?: { comments: number; attachments: number; subtasks?: number };
  comments?: Comment[];
  attachments?: Attachment[];
  activities?: { id: string; action: string; createdAt: string; actor: { id: string; name: string } }[];
}

export interface Comment {
  id: string; taskId: string; authorId: string; body: string; parentId?: string | null;
  createdAt: string; updatedAt: string;
  author: { id: string; name: string; avatarUrl?: string | null };
}

export interface Attachment {
  id: string; taskId?: string | null; workspaceId: string; filename: string;
  mimeType: string; size: number; createdAt: string;
  uploadedBy?: { id: string; name: string };
}

export interface AppNotification {
  id: string; userId: string; workspaceId?: string | null; type: string;
  title: string; body?: string | null; link?: string | null; readAt?: string | null; createdAt: string;
}

export interface Paginated<T> { data: T[]; meta: { page: number; limit: number; total: number; totalPages: number } }
