import { describe, expect, it } from 'vitest';
import {
  buildClientTaskWhere,
  computeClientHealth,
  deriveServiceTags,
  doesTaskBelongToClient,
  summarizeBrandTasks,
} from '../utils/clientBrandScope';

describe('Client brand-scoped task attachment', () => {
  const brandA = { id: 10, name: 'Satish Bobade', companyName: 'Advait Share Market Academy' };
  const brandB = { id: 20, name: 'Komal', companyName: 'ICW by Suko' };

  it('matches only tasks linked to the client brand via clientId, project.clientId, or unlinked clientName alias', () => {
    const tasks = [
      // Belongs to Brand A via clientId
      { id: 1, clientId: 10, clientName: 'Advait Share Market Academy', assignedTo: { id: 5, name: 'Prem' }, status: 'Pending', deadline: new Date(Date.now() + 86400000) },
      // Belongs to Brand A via project.clientId
      { id: 2, clientId: null, project: { clientId: 10 }, assignedTo: { id: 5, name: 'Prem' }, status: 'Approved', deadline: new Date(Date.now() - 86400000) },
      // Belongs to Brand A via unlinked brand companyName
      { id: 3, clientId: null, clientName: 'Advait Share Market Academy', assignedTo: { id: 7, name: 'Urvashi' }, status: 'In Progress', deadline: new Date(Date.now() - 3600000) },
      // Same employee Prem (id: 5), BUT belongs to Brand B -> MUST NOT leak into Brand A
      { id: 4, clientId: 20, clientName: 'ICW by Suko', assignedTo: { id: 5, name: 'Prem' }, status: 'Pending', deadline: new Date(Date.now() + 86400000) },
      // Same employee Prem, internal task without client -> MUST NOT leak into Brand A
      { id: 5, clientId: null, clientName: null, assignedTo: { id: 5, name: 'Prem' }, status: 'Pending', deadline: new Date(Date.now() + 86400000) },
    ];

    const brandATasks = tasks.filter((t) => doesTaskBelongToClient(t, brandA));
    const brandBTasks = tasks.filter((t) => doesTaskBelongToClient(t, brandB));

    expect(brandATasks.map((t) => t.id)).toEqual([1, 2, 3]);
    expect(brandBTasks.map((t) => t.id)).toEqual([4]);

    const summaryA = summarizeBrandTasks(brandATasks);
    expect(summaryA.totalTasks).toBe(3);
    expect(summaryA.completedCount).toBe(1);
    expect(summaryA.openCount).toBe(2);
    expect(summaryA.overdueCount).toBe(1);
    expect(summaryA.assignedTeam).toHaveLength(2);
    expect(summaryA.assignedTeam.find((m) => m.id === 5)?.totalCount).toBe(2);
  });

  it('builds strict Prisma where clause restricting clientName alias lookup to clientId: null', () => {
    const where = buildClientTaskWhere([brandA]);
    expect(where.isDeleted).toBe(false);
    expect(where.OR).toEqual(
      expect.arrayContaining([
        { clientId: { in: [10] } },
        { project: { clientId: { in: [10] } } },
      ])
    );
    const aliasClause = where.OR.find((c: any) => Array.isArray(c.AND));
    expect(aliasClause.AND[0]).toEqual({ clientId: null });
  });

  it('computes client health and derives deduplicated service tags', () => {
    expect(computeClientHealth('Active', 0)).toBe('On track');
    expect(computeClientHealth('Active', 2)).toBe('At risk');
    expect(computeClientHealth('At-Risk', 0)).toBe('At risk');
    expect(computeClientHealth('Paused', 3)).toBe('Paused');

    expect(
      deriveServiceTags('Website · Digital marketing, website', [{ name: 'SEO' }, { name: 'Website' }])
    ).toEqual(['Website', 'Digital marketing', 'SEO']);
  });
});
