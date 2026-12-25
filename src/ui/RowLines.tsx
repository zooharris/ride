/**
 * A row's detail in groups (Build 1, Stage 2). On a wide screen the groups run on one line with dots between; on an
 * iPhone each group has a line of its own and no dot between, so a line never breaks at a dot or in the middle of a figure.
 */
export function RowLines({ groups, title }: { groups: Array<string | false | undefined>; /** What a short word in the row stands for. */ title?: string }) {
  const list = groups.filter((g): g is string => !!g);
  return <span class="row-lines" title={title}>{list.map((g, i) => <span key={i} class="row-line">{i > 0 && <span class="row-line-dot">{' · '}</span>}{g}</span>)}</span>;
}
