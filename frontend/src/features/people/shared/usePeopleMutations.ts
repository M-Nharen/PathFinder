import { useMutation, useQueryClient } from '@tanstack/react-query';
import { peopleApi, qk, type ID, type Person, type PersonInput } from '@/api';
import { toast } from '@/components/ui';

/** Person create/update/delete with cache updates shared by the list and the person page. */
export function usePeopleMutations() {
  const qc = useQueryClient();
  const refresh = () => {
    qc.invalidateQueries({ queryKey: qk.people });
    qc.invalidateQueries({ queryKey: qk.groups });
    qc.invalidateQueries({ queryKey: ['workload'] });
  };

  const update = useMutation({
    mutationFn: ({ id, body }: { id: ID; body: Partial<PersonInput> }) => peopleApi.update(id, body),
    onMutate: async ({ id, body }) => {
      await qc.cancelQueries({ queryKey: qk.people });
      const prev = qc.getQueryData<Person[]>(qk.people);
      if (prev) qc.setQueryData<Person[]>(qk.people, prev.map((p) => (p.id === id ? { ...p, ...body } as Person : p)));
      return { prev };
    },
    onError: (e, _v, ctx) => { if (ctx?.prev) qc.setQueryData(qk.people, ctx.prev); toast.fromError(e, 'Could not save'); },
    onSuccess: (p) => { qc.setQueryData(qk.person(p.id), p); toast.success('Saved'); },
    onSettled: refresh,
  });

  const create = useMutation({
    mutationFn: (body: PersonInput) => peopleApi.create(body),
    onSuccess: (p) => { toast.success(`${p.name} added`); },
    onError: (e) => toast.fromError(e, 'Could not add person'),
    onSettled: refresh,
  });

  const remove = useMutation({
    mutationFn: (id: ID) => peopleApi.remove(id),
    onSuccess: () => toast.success('Person deleted'),
    onError: (e) => toast.fromError(e, 'Could not delete'),
    onSettled: refresh,
  });

  return { update, create, remove };
}
