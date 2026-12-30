import { Button, PageHeading } from "watch-this";

export function WithActions() {
  return (
    <PageHeading
      title="My Lists"
      actions={
        <>
          <Button variant="outline">Archive</Button>
          <Button>Create List</Button>
        </>
      }
    />
  );
}

export function InsideAList() {
  return (
    <PageHeading
      title="Weekend Watchlist"
      back={{ href: "/lists", label: "Back to My Lists" }}
      meta={<p className="text-sm text-gray-400">Private · 12 items</p>}
      description="Things we actually intend to finish."
      stackActions
      actions={
        <>
          <Button variant="outline">Share</Button>
          <Button variant="outline">Settings</Button>
          <Button>Add Content</Button>
        </>
      }
    />
  );
}
