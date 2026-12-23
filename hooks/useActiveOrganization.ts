import { useCallback, useEffect, useState } from 'react';
import { useUserData } from './useUserData';
import {
  getMyOrganizations,
  OrganizationMembership,
} from '../services/marketplace/organizationService';

const ACTIVE_ORG_STORAGE_KEY = 'sikaads_active_org_id';

export const useActiveOrganization = () => {
  const { user } = useUserData();
  const [memberships, setMemberships] = useState<OrganizationMembership[]>([]);
  const [activeOrgId, setActiveOrgIdState] = useState<string>(() => {
    try {
      return localStorage.getItem(ACTIVE_ORG_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!user?.id) {
      setMemberships([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const list = await getMyOrganizations(user.id);
      setMemberships(list);
      if (list.length > 0) {
        const stored = localStorage.getItem(ACTIVE_ORG_STORAGE_KEY);
        const exists = list.some((m) => m.organization.id === stored);
        const nextId = exists && stored ? stored : list[0].organization.id;
        setActiveOrgIdState(nextId);
        localStorage.setItem(ACTIVE_ORG_STORAGE_KEY, nextId);
      } else {
        setActiveOrgIdState('');
      }
    } catch (err: any) {
      setError(err?.message || 'Impossible de charger vos organisations.');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const setActiveOrgId = useCallback((orgId: string) => {
    setActiveOrgIdState(orgId);
    try {
      localStorage.setItem(ACTIVE_ORG_STORAGE_KEY, orgId);
    } catch {}
  }, []);

  const activeMembership =
    memberships.find((m) => m.organization.id === activeOrgId) || memberships[0] || null;

  return {
    memberships,
    activeMembership,
    activeOrg: activeMembership?.organization || null,
    memberRole: activeMembership?.member_role || null,
    canManage:
      activeMembership?.member_role === 'owner' || activeMembership?.member_role === 'manager',
    isOwner: activeMembership?.member_role === 'owner',
    loading,
    error,
    setActiveOrgId,
    refresh,
  };
};
