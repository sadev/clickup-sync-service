// In-memory task storage
const tasks = new Map();
const webhookSubscriptions = new Set();

// Initialize with sample data
function initializeSampleData() {
  const sampleTask = {
    task_id: "tsk_9001",
    workspace_id: "wk_123",
    title: "Site survey + MPU review",
    description: "Collect photos, validate MPU constraints, confirm permit plan.",
    status: "REVIEW",
    priority: "high",
    assignees: [{ user_id: "usr_7", name: "Alex" }],
    tags: ["solar", "permit"],
    custom_fields: { 
      ahj: "Los Angeles", 
      utility: "SCE",
      system_size_kw: 8.2 
    },
    created_at: "2025-12-10T17:01:00.000Z",
    updated_at: "2025-12-20T18:20:10.000Z",
    is_deleted: false,
    version: 17
  };

  tasks.set(sampleTask.task_id, sampleTask);

  // Add more sample tasks
  for (let i = 1; i <= 10; i++) {
    const task = {
      task_id: `tsk_${9000 + i}`,
      workspace_id: "wk_123",
      title: `Sample Task ${i}`,
      description: `Description for task ${i}`,
      status: i % 3 === 0 ? "DONE" : i % 2 === 0 ? "REVIEW" : "INTAKE",
      priority: i % 2 === 0 ? "high" : "medium",
      assignees: [{ user_id: `usr_${i}`, name: `User ${i}` }],
      tags: ["tag1", "tag2"],
      custom_fields: { field1: `value${i}` },
      created_at: new Date(Date.now() - (10 - i) * 86400000).toISOString(),
      updated_at: new Date(Date.now() - (10 - i) * 3600000).toISOString(),
      is_deleted: false,
      version: i
    };
    tasks.set(task.task_id, task);
  }
}

initializeSampleData();

export const storage = {
  // Task operations
  getTask(taskId) {
    return tasks.get(taskId);
  },

  getAllTasks() {
    return Array.from(tasks.values());
  },

  listTasks(workspaceId, updatedSince, limit = 100) {
    let filteredTasks = Array.from(tasks.values());

    // Filter by workspace
    if (workspaceId) {
      filteredTasks = filteredTasks.filter(t => t.workspace_id === workspaceId);
    }

    // Filter by updated_since
    if (updatedSince) {
      const sinceDate = new Date(updatedSince);
      filteredTasks = filteredTasks.filter(t => new Date(t.updated_at) >= sinceDate);
    }

    // Sort by updated_at
    filteredTasks.sort((a, b) => 
      new Date(a.updated_at).getTime() - new Date(b.updated_at).getTime()
    );

    return filteredTasks;
  },

  createTask(task) {
    const newTask = {
      ...task,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      is_deleted: false,
      version: 1
    };
    tasks.set(newTask.task_id, newTask);
    return newTask;
  },

  updateTask(taskId, updates, actorUserId = "usr_42") {
    const task = tasks.get(taskId);
    if (!task) return null;

    const oldTask = { ...task };
    const changes = { fields: [] };

    // Track changes
    for (const [key, value] of Object.entries(updates)) {
      if (task[key] !== value) {
        changes.fields.push(key);
        changes[key] = {
          from: task[key],
          to: value
        };
        task[key] = value;
      }
    }

    task.updated_at = new Date().toISOString();
    task.version = (task.version || 1) + 1;
    tasks.set(taskId, task);

    return {
      task,
      changes,
      actor: { user_id: actorUserId }
    };
  },

  deleteTask(taskId) {
    const task = tasks.get(taskId);
    if (!task) return null;
    
    task.is_deleted = true;
    task.updated_at = new Date().toISOString();
    tasks.set(taskId, task);
    return task;
  },

  // Webhook operations
  registerWebhook(url) {
    webhookSubscriptions.add(url);
    return true;
  },

  unregisterWebhook(url) {
    return webhookSubscriptions.delete(url);
  },

  getWebhooks() {
    return Array.from(webhookSubscriptions);
  }
};
