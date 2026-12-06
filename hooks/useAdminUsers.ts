import { useState, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { Profile, UserRole } from '@/types';

export function useAdminUsers() {
  const [users, setUsers] = useState<Profile[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchUsers = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);

      const { data, error: fetchError } = await supabase
        .from('profiles')
        .select('*')
        .order('created_at', { ascending: false });

      if (fetchError) throw fetchError;
      setUsers(data || []);
    } catch (err: any) {
      const errorMessage = err.message || 'Failed to fetch users';
      setError(errorMessage);
      console.error('Error fetching users:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const updateUserRole = useCallback(
    async (userId: string, newRole: UserRole) => {
      try {
        setError(null);

        const { error: updateError } = await supabase.rpc('admin_set_profile_role', {
          p_user_id: userId,
          p_new_role: newRole,
        });

        if (updateError) throw updateError;

        await fetchUsers();

        return true;
      } catch (err: any) {
        const errorMessage = err.message || 'Failed to update user role';
        setError(errorMessage);
        console.error('Error updating user role:', err);
        return false;
      }
    },
    [fetchUsers]
  );

  return {
    users,
    isLoading,
    error,
    fetchUsers,
    updateUserRole,
  };
}
