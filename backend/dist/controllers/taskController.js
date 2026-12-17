"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.bulkDeleteTasks = exports.deleteTask = exports.updateTaskStatus = exports.updateTask = exports.getTaskById = exports.getMyTasks = exports.getTasks = exports.createTask = void 0;
const activityLogUtils_1 = require("../utils/activityLogUtils");
const notificationUtils_1 = require("../utils/notificationUtils");
const rbac_1 = require("../utils/rbac");
const cache_1 = require("../utils/cache");
const prismaClient_1 = __importDefault(require("../prismaClient"));
// @desc    Create a task
// @route   POST /api/tasks
// @access  Private/SuperAdmin, Manager
const createTask = async (req, res) => {
    try {
        const { title, description, departmentId, category, assignedToId, priority, deadline, proofRequired, proofType, clientId, projectId, clientName, clientDetails, driveLink, socialMediaPlatform, postType, githubRepo, environment, clientVisible } = req.body;
        let resolvedClientName = clientName;
        let parsedClientId = clientId ? Number(clientId) : null;
        const parsedProjectId = projectId ? Number(projectId) : null;
        // Parallelize independent read validations to minimize DB latency
        const [department, assignee, projectRecord, teamMembership, clientRecord] = await Promise.all([
            prismaClient_1.default.department.findFirst({
                where: { id: Number(departmentId), organizationId: req.user.organizationId }
            }),
            assignedToId
                ? prismaClient_1.default.user.findFirst({
                    where: { id: Number(assignedToId), organizationId: req.user.organizationId }
                })
                : Promise.resolve(null),
            parsedProjectId
                ? prismaClient_1.default.project.findFirst({
                    where: {
                        id: parsedProjectId,
                        isActive: true,
                        organizationId: req.user.organizationId,
                        ...(req.user.role === 'ProjectManager'
                            ? { memberships: { some: { userId: req.user.id, role: 'Manager' } } }
                            : {})
                    },
                    select: { clientId: true }
                })
                : Promise.resolve(null),
            req.user.role === 'TeamLead' && assignedToId
                ? prismaClient_1.default.teamMembership.findFirst({
                    where: {
                        userId: Number(assignedToId),
                        team: {
                            isActive: true,
                            OR: [{ leadId: req.user.id }, { members: { some: { userId: req.user.id } } }]
                        }
                    }
                })
                : Promise.resolve(null),
            parsedClientId
                ? prismaClient_1.default.client.findFirst({
                    where: { id: parsedClientId, organizationId: req.user.organizationId },
                    select: { name: true }
                })
                : Promise.resolve(null),
        ]);
        if (!department)
            return res.status(400).json({ message: 'Department must belong to your organization.' });
        if (assignedToId) {
            if (!assignee || (assignee.departmentId !== null && assignee.departmentId !== Number(departmentId))) {
                return res.status(400).json({ message: 'Assigned employee must belong to the selected department.' });
            }
            if (!(0, rbac_1.canAssignTaskToRole)(req.user.role, assignee.role)) {
                return res.status(403).json({ message: 'Employees cannot assign tasks to Admins, Managers, or Team Leads.' });
            }
        }
        if (parsedProjectId && req.user.role !== 'ProjectManager') {
            if (!projectRecord)
                return res.status(400).json({ message: 'Project must belong to your organization.' });
            if (parsedClientId && parsedClientId !== projectRecord.clientId) {
                return res.status(400).json({ message: 'Task client must match its project client' });
            }
            parsedClientId = projectRecord.clientId;
        }
        if (req.user.role === 'ProjectManager') {
            if (!parsedProjectId) {
                return res.status(400).json({ message: 'Project managers can only create tasks within their assigned projects' });
            }
            if (!projectRecord)
                return res.status(403).json({ message: 'You are not assigned to manage this project' });
            if (parsedClientId && parsedClientId !== projectRecord.clientId) {
                return res.status(400).json({ message: 'Task client must match its project client' });
            }
            parsedClientId = projectRecord.clientId;
            if (assignedToId) {
                const membership = await prismaClient_1.default.projectMembership.findUnique({
                    where: {
                        projectId_userId: {
                            projectId: parsedProjectId,
                            userId: Number(assignedToId)
                        }
                    }
                });
                if (!membership)
                    return res.status(400).json({ message: 'Assignee must belong to the project team' });
            }
        }
        if (req.user.role === 'TeamLead') {
            if (!assignedToId) {
                return res.status(400).json({ message: 'Team leads must assign new tasks to a team member' });
            }
            if (!teamMembership) {
                return res.status(403).json({ message: 'You can only assign tasks to members of your teams' });
            }
        }
        if (parsedClientId) {
            if (!clientRecord)
                return res.status(400).json({ message: 'Client must belong to your organization.' });
            if (!resolvedClientName)
                resolvedClientName = clientRecord.name;
        }
        else if (typeof resolvedClientName === 'string' && resolvedClientName.trim() && typeof prismaClient_1.default.client?.findFirst === 'function') {
            const trimmedBrand = resolvedClientName.trim();
            const matchedClient = await prismaClient_1.default.client.findFirst({
                where: {
                    organizationId: req.user.organizationId,
                    isActive: true,
                    OR: [
                        { name: { equals: trimmedBrand, mode: 'insensitive' } },
                        { companyName: { equals: trimmedBrand, mode: 'insensitive' } },
                    ],
                },
                select: { id: true, name: true },
            });
            if (matchedClient) {
                parsedClientId = matchedClient.id;
                resolvedClientName = matchedClient.name;
            }
        }
        const task = await prismaClient_1.default.task.create({
            data: {
                title,
                organizationId: req.user.organizationId,
                description,
                departmentId: Number(departmentId),
                category,
                assignedToId: assignedToId ? Number(assignedToId) : null,
                assignedById: req.user.id,
                priority: priority || 'Medium',
                deadline: new Date(deadline),
                proofRequired: proofRequired ?? true,
                proofType,
                status: 'Pending',
                clientId: parsedClientId,
                projectId: parsedProjectId,
                clientName: resolvedClientName,
                clientDetails,
                driveLink,
                socialMediaPlatform,
                postType,
                githubRepo,
                environment,
                clientVisible: typeof clientVisible === 'boolean' ? clientVisible : Boolean(parsedClientId || parsedProjectId),
            },
        });
        (0, cache_1.invalidateDashboardCache)(req.user.organizationId);
        const dispatchNotifications = async () => {
            const promises = [];
            if (assignedToId) {
                promises.push((0, notificationUtils_1.createNotification)({
                    userId: Number(assignedToId),
                    title: 'New Task Assigned',
                    message: `New task assigned: ${task.title}`,
                    type: 'task_assigned',
                    entityType: 'Task',
                    entityId: task.id
                }));
            }
            if (!(0, rbac_1.roleMatches)(req.user.role, ['SuperAdmin', 'Admin', 'OperationsManager'])) {
                const adminsAndManagers = await prismaClient_1.default.user.findMany({
                    where: { role: { in: ['SuperAdmin', 'Admin', 'OperationsManager'] }, organizationId: req.user.organizationId },
                    select: { id: true }
                });
                for (const admin of adminsAndManagers) {
                    promises.push((0, notificationUtils_1.createNotification)({
                        userId: admin.id,
                        title: 'Employee Assigned Task',
                        message: `${req.user.name} assigned a task: ${task.title}`,
                        type: 'task_assigned',
                        entityType: 'Task',
                        entityId: task.id
                    }));
                }
            }
            await Promise.allSettled(promises);
        };
        if (process.env.NODE_ENV === 'test') {
            await dispatchNotifications();
        }
        else {
            void dispatchNotifications();
        }
        res.status(201).json(task);
    }
    catch (error) {
        console.error('Create Task Error:', error);
        res.status(500).json({ message: 'Server error creating task' });
    }
};
exports.createTask = createTask;
// @desc    Get all tasks
// @route   GET /api/tasks
// @access  Private
const getTasks = async (req, res) => {
    try {
        const { role, id } = req.user;
        // Build where clause based on role
        let whereClause = {
            isDeleted: false,
            organizationId: req.user.organizationId
        };
        if ((0, rbac_1.roleMatches)(role, ['SuperAdmin', 'Admin', 'OperationsManager'])) {
        }
        else if (role === 'ProjectManager') {
            whereClause.project = { memberships: { some: { userId: id } } };
        }
        else if (role === 'TeamLead') {
            const memberships = await prismaClient_1.default.teamMembership.findMany({
                where: {
                    team: {
                        isActive: true,
                        OR: [{ leadId: id }, { members: { some: { userId: id } } }]
                    }
                },
                select: { userId: true }
            });
            const teamUserIds = [...new Set([id, ...memberships.map(membership => membership.userId)])];
            whereClause.OR = [
                { assignedToId: { in: teamUserIds } },
                { assignedById: id }
            ];
        }
        else {
            // Employee sees their assigned tasks and tasks they created
            whereClause = { ...whereClause, OR: [{ assignedToId: id }, { assignedById: id }] };
        }
        // Apply query filters
        if (req.query.departmentId)
            whereClause.departmentId = Number(req.query.departmentId);
        if (req.query.status)
            whereClause.status = String(req.query.status);
        if (req.query.priority)
            whereClause.priority = String(req.query.priority);
        if (req.query.assignedToId)
            whereClause.assignedToId = Number(req.query.assignedToId);
        if (req.query.clientId)
            whereClause.clientId = Number(req.query.clientId);
        if (req.query.projectId)
            whereClause.projectId = Number(req.query.projectId);
        // Check for overdue status dynamically if requested, otherwise return all
        // Since overdue is derived, we handle standard statuses here
        const tasks = await prismaClient_1.default.task.findMany({
            where: whereClause,
            include: {
                assignedTo: { select: { id: true, name: true, role: true } },
                assignedBy: { select: { id: true, name: true, role: true } },
                department: { select: { id: true, name: true } },
                client: { select: { id: true, name: true } },
                project: { select: { id: true, name: true } },
            },
            orderBy: { createdAt: 'desc' }
        });
        res.json(tasks);
    }
    catch (error) {
        console.error('Get Tasks Error:', error);
        res.status(500).json({ message: 'Server error fetching tasks' });
    }
};
exports.getTasks = getTasks;
// @desc    Get my tasks (Employee specific)
// @route   GET /api/tasks/my
// @access  Private
const getMyTasks = async (req, res) => {
    try {
        const tasks = await prismaClient_1.default.task.findMany({
            where: {
                assignedToId: req.user.id,
                isDeleted: false,
                organizationId: req.user.organizationId
            },
            include: {
                department: { select: { id: true, name: true } },
                assignedBy: { select: { id: true, name: true, role: true } },
            },
            orderBy: { createdAt: 'desc' }
        });
        res.json(tasks);
    }
    catch (error) {
        console.error('Get My Tasks Error:', error);
        res.status(500).json({ message: 'Server error' });
    }
};
exports.getMyTasks = getMyTasks;
// @desc    Get task by ID
// @route   GET /api/tasks/:id
// @access  Private
const getTaskById = async (req, res) => {
    try {
        const taskId = Number(req.params.id);
        if (isNaN(taskId))
            return res.status(400).json({ message: 'Invalid task ID' });
        let teamUserIds = [];
        if (req.user.role === 'TeamLead') {
            const memberships = await prismaClient_1.default.teamMembership.findMany({
                where: { team: { isActive: true, leadId: req.user.id } },
                select: { userId: true }
            });
            teamUserIds = [...new Set([req.user.id, ...memberships.map(membership => membership.userId)])];
        }
        const task = await prismaClient_1.default.task.findFirst({
            where: {
                id: taskId,
                isDeleted: false,
                organizationId: req.user.organizationId,
                ...(req.user.role === 'ProjectManager' && {
                    project: { memberships: { some: { userId: req.user.id } } }
                }),
                ...(req.user.role === 'TeamLead' && {
                    OR: [
                        { assignedToId: { in: teamUserIds } },
                        { assignedById: req.user.id }
                    ]
                })
            },
            include: {
                assignedTo: { select: { id: true, name: true, role: true } },
                assignedBy: { select: { id: true, name: true, role: true } },
                department: { select: { id: true, name: true } },
                submissions: {
                    where: { isDeleted: false },
                    include: { user: { select: { id: true, name: true } } },
                    orderBy: { createdAt: 'desc' }
                },
                comments: {
                    include: { user: { select: { id: true, name: true } } },
                    orderBy: { createdAt: 'asc' }
                }
            }
        });
        if (!task)
            return res.status(404).json({ message: 'Task not found' });
        // Validate access
        const { role, id } = req.user;
        if (!(0, rbac_1.roleMatches)(role, ['SuperAdmin', 'Admin', 'OperationsManager']) &&
            role !== 'ProjectManager' && role !== 'TeamLead') {
            if (task.assignedToId !== id && task.assignedById !== id) {
                return res.status(403).json({ message: 'Not authorized to view this task' });
            }
        }
        res.json(task);
    }
    catch (error) {
        console.error('Get Task Error:', error);
        res.status(500).json({ message: 'Server error' });
    }
};
exports.getTaskById = getTaskById;
// @desc    Update task details
// @route   PUT /api/tasks/:id
// @access  Private/SuperAdmin, Manager
const updateTask = async (req, res) => {
    try {
        const taskId = Number(req.params.id);
        if (isNaN(taskId))
            return res.status(400).json({ message: 'Invalid task ID' });
        const existingTask = await prismaClient_1.default.task.findFirst({
            where: {
                id: taskId,
                isDeleted: false,
                organizationId: req.user.organizationId,
                ...(req.user.role === 'ProjectManager' && {
                    project: { memberships: { some: { userId: req.user.id, role: 'Manager' } } }
                })
            }
        });
        if (!existingTask)
            return res.status(404).json({ message: 'Task not found' });
        const isAdminOrManager = (0, rbac_1.roleMatches)(req.user.role, ['SuperAdmin', 'Admin', 'OperationsManager']);
        const canManageTask = isAdminOrManager || req.user.role === 'ProjectManager';
        // Block if approved (unless SuperAdmin or Manager)
        if (!canManageTask) {
            if (existingTask.assignedById !== req.user.id) {
                return res.status(403).json({ message: 'Not authorized to edit this task' });
            }
            if (existingTask.status === 'Approved') {
                return res.status(403).json({ message: 'Cannot edit an approved task' });
            }
        }
        const { title, description, category, assignedToId, priority, deadline, proofRequired, proofType, clientId, projectId, clientName, clientDetails, driveLink, socialMediaPlatform, postType, githubRepo, environment, status, clientVisible } = req.body;
        if (status !== undefined && status !== existingTask.status && !canManageTask) {
            return res.status(403).json({ message: 'Only SuperAdmin or Manager can change task status directly' });
        }
        const nextAssignedToId = assignedToId === undefined
            ? existingTask.assignedToId
            : (assignedToId ? Number(assignedToId) : null);
        if (nextAssignedToId && nextAssignedToId !== existingTask.assignedToId) {
            const targetUser = await prismaClient_1.default.user.findUnique({ where: { id: nextAssignedToId } });
            if (!targetUser || (targetUser.departmentId !== null && targetUser.departmentId !== existingTask.departmentId)) {
                return res.status(400).json({ message: 'Assigned employee must belong to the task department.' });
            }
            if (!(0, rbac_1.canAssignTaskToRole)(req.user.role, targetUser.role)) {
                return res.status(403).json({ message: 'Employees cannot assign tasks to Admins, Managers, or Team Leads.' });
            }
            if (req.user.role === 'ProjectManager' && existingTask.projectId) {
                const membership = await prismaClient_1.default.projectMembership.findUnique({
                    where: {
                        projectId_userId: {
                            projectId: existingTask.projectId,
                            userId: nextAssignedToId
                        }
                    }
                });
                if (!membership)
                    return res.status(400).json({ message: 'Assignee must belong to the project team.' });
            }
        }
        const updatedTask = await prismaClient_1.default.task.update({
            where: { id: taskId, organizationId: req.user.organizationId },
            data: {
                title,
                description,
                category,
                assignedToId: nextAssignedToId,
                priority,
                deadline: deadline ? new Date(deadline) : undefined,
                proofRequired,
                proofType,
                ...(canManageTask && clientId !== undefined ? { clientId: clientId ? Number(clientId) : null } : {}),
                ...(canManageTask && projectId !== undefined ? { projectId: projectId ? Number(projectId) : null } : {}),
                clientName,
                clientDetails,
                driveLink,
                socialMediaPlatform,
                postType,
                githubRepo,
                environment,
                status: canManageTask ? status : undefined,
                clientVisible: canManageTask && typeof clientVisible === 'boolean' ? clientVisible : undefined
            }
        });
        await (0, activityLogUtils_1.createActivityLog)({
            userId: req.user.id,
            action: 'TASK_UPDATED',
            entityType: 'Task',
            entityId: updatedTask.id,
            description: `Updated task: ${updatedTask.title}`,
            req
        });
        if (updatedTask.assignedToId) {
            await (0, notificationUtils_1.createNotification)({
                userId: updatedTask.assignedToId,
                title: 'Task Updated',
                message: `Task updated: ${updatedTask.title}`,
                type: 'system',
                entityType: 'Task',
                entityId: updatedTask.id
            });
        }
        res.json(updatedTask);
    }
    catch (error) {
        console.error('Update Task Error:', error);
        res.status(500).json({ message: 'Server error' });
    }
};
exports.updateTask = updateTask;
// @desc    Update task status
// @route   PATCH /api/tasks/:id/status
// @access  Private
const updateTaskStatus = async (req, res) => {
    try {
        const taskId = Number(req.params.id);
        if (isNaN(taskId))
            return res.status(400).json({ message: 'Invalid task ID' });
        const { status } = req.body;
        let teamUserIds = [];
        if (req.user.role === 'TeamLead') {
            const memberships = await prismaClient_1.default.teamMembership.findMany({
                where: { team: { isActive: true, leadId: req.user.id } },
                select: { userId: true }
            });
            teamUserIds = [...new Set([req.user.id, ...memberships.map(membership => membership.userId)])];
        }
        const task = await prismaClient_1.default.task.findFirst({
            where: {
                id: taskId,
                isDeleted: false,
                organizationId: req.user.organizationId,
                ...(req.user.role === 'ProjectManager' && {
                    project: { memberships: { some: { userId: req.user.id, role: 'Manager' } } }
                }),
                ...(req.user.role === 'TeamLead' && {
                    OR: [
                        { assignedToId: { in: teamUserIds } },
                        { assignedById: req.user.id }
                    ]
                })
            }
        });
        if (!task)
            return res.status(404).json({ message: 'Task not found' });
        // Role-based restrictions
        if (!(0, rbac_1.roleMatches)(req.user.role, ['SuperAdmin', 'Admin', 'OperationsManager']) &&
            req.user.role !== 'ProjectManager' && req.user.role !== 'TeamLead') {
            if (task.assignedToId !== req.user.id) {
                return res.status(403).json({ message: 'Not authorized' });
            }
            if (status === 'Approved' || status === 'Completed' || status === 'Rejected') {
                return res.status(403).json({ message: 'Employees cannot approve, complete, or reject tasks directly' });
            }
            // Employee can only set to 'In Progress' directly via this endpoint
            if (status !== 'In Progress') {
                return res.status(403).json({ message: 'Employees can only update status to In Progress directly' });
            }
        }
        const updatedTask = await prismaClient_1.default.task.update({
            where: { id: taskId, organizationId: req.user.organizationId },
            data: { status }
        });
        await (0, activityLogUtils_1.createActivityLog)({
            userId: req.user.id,
            action: 'TASK_STATUS_UPDATED',
            entityType: 'Task',
            entityId: updatedTask.id,
            description: `Task status updated to ${status}`,
            req
        });
        res.json(updatedTask);
    }
    catch (error) {
        console.error('Update Status Error:', error);
        res.status(500).json({ message: 'Server error' });
    }
};
exports.updateTaskStatus = updateTaskStatus;
// @desc    Delete/Archive task
// @route   DELETE /api/tasks/:id
// @access  Private/SuperAdmin
const deleteTask = async (req, res) => {
    try {
        const taskId = Number(req.params.id);
        const task = await prismaClient_1.default.task.findFirst({
            where: { id: taskId, organizationId: req.user.organizationId }
        });
        if (!task)
            return res.status(404).json({ message: 'Task not found' });
        if (!(0, rbac_1.roleMatches)(req.user.role, ['SuperAdmin', 'Admin', 'OperationsManager'])) {
            if (task.assignedById !== req.user.id) {
                return res.status(403).json({ message: 'Not authorized to delete this task' });
            }
        }
        // Soft delete the task
        await prismaClient_1.default.task.update({
            where: { id: taskId, organizationId: req.user.organizationId },
            data: { isDeleted: true }
        });
        res.json({ message: 'Task deleted successfully' });
    }
    catch (error) {
        console.error('Delete Task Error:', error);
        res.status(500).json({ message: 'Server error' });
    }
};
exports.deleteTask = deleteTask;
// @desc    Bulk delete tasks
// @route   DELETE /api/tasks/bulk
// @access  Private
const bulkDeleteTasks = async (req, res) => {
    try {
        const ids = req.body?.ids;
        if (!Array.isArray(ids) || ids.length === 0) {
            return res.status(400).json({ message: 'A non-empty array of task IDs is required' });
        }
        const numericIds = ids.map(Number).filter(n => !isNaN(n));
        if (numericIds.length === 0) {
            return res.status(400).json({ message: 'Valid task IDs are required' });
        }
        const whereClause = {
            id: { in: numericIds },
            isDeleted: false,
            organizationId: req.user.organizationId
        };
        if (!(0, rbac_1.roleMatches)(req.user.role, ['SuperAdmin', 'Admin', 'OperationsManager'])) {
            whereClause.assignedById = req.user.id;
        }
        const deleted = await prismaClient_1.default.task.updateMany({ where: whereClause, data: { isDeleted: true } });
        res.json({ message: `${deleted.count} tasks deleted successfully` });
    }
    catch (error) {
        console.error('Bulk Delete Task Error:', error);
        res.status(500).json({ message: 'Server error' });
    }
};
exports.bulkDeleteTasks = bulkDeleteTasks;
