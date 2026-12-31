"use client";

import {
  Archive,
  FileStack,
  Globe,
  Lock,
  Plus,
  RefreshCw,
  Settings,
  Share,
  Users,
} from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { useProgressRouter } from "@/hooks/useProgressRouter";
import type { MemberList } from "@/lib/lists/types";

import { PageHeading } from "../shell/PageHeading";
import ListSettingsModal from "./ListSettingsModal";
import { ShareListModal } from "./share/ShareListModal";

interface ListHeaderProps {
  initialList: MemberList;
}

export default function ListHeader({ initialList }: ListHeaderProps) {
  const router = useProgressRouter();
  const [list, setList] = useState(initialList);
  // Not from state, which would keep the old access after a refresh.
  const { access } = initialList;
  const isOwner = access === "owner";
  const [showShareModal, setShowShareModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);

  const handleListUpdate = (updatedList: {
    name?: string;
    description?: string | null;
    listType?: "mixed" | "movies" | "tv";
    isPublic?: boolean;
    isArchived?: boolean;
    syncWatchStatus?: boolean;
  }) => {
    setList((prev) => ({ ...prev, ...updatedList }));
    router.refresh();
  };

  const leavePage = () => {
    router.replace("/lists");
  };

  return (
    <>
      <PageHeading
        title={list.name}
        back={{ href: "/lists", label: "Back to My Lists" }}
        meta={
          <ListFacts
            list={{ ...list, collaborators: initialList.collaborators }}
          />
        }
        description={list.description}
        stackActions
        actions={
          <>
            <Button
              variant="outline"
              onClick={() => setShowShareModal(true)}
            >
              <Share className="mr-2 h-4 w-4" />
              Share
            </Button>
            <Button variant="outline" onClick={() => setShowSettingsModal(true)}>
              <Settings className="mr-2 h-4 w-4" />
              Settings
            </Button>
            {access !== "viewer" && (
              <Button
                onClick={() => router.push("/search")}
                aria-label="Add Content"
              >
                <Plus className="mr-2 h-5 w-5" />
                Add
                <span className="ml-1 hidden sm:inline">Content</span>
              </Button>
            )}
          </>
        }
      />

      <ShareListModal
        isOpen={showShareModal}
        onClose={() => setShowShareModal(false)}
        list={{ ...list, access, collaborators: initialList.collaborators }}
        onPublicChange={(isPublic) => handleListUpdate({ isPublic })}
        onMembersChange={() => router.refresh()}
        onLeft={leavePage}
      />

      {/* List Settings Modal */}
      {list && (
        <ListSettingsModal
          isOpen={showSettingsModal}
          onClose={() => setShowSettingsModal(false)}
          list={list}
          isOwner={isOwner}
          onListUpdate={handleListUpdate}
          onListDelete={leavePage}
        />
      )}
    </>
  );
}

function ListFacts({ list }: { list: MemberList }) {
  const facts = [
    list.isArchived && { icon: Archive, text: "Archived" },
    list.isPublic
      ? { icon: Globe, text: "Public" }
      : { icon: Lock, text: "Private" },
    list.syncWatchStatus && { icon: RefreshCw, text: "Sync" },
    list.collaborators > 0 && {
      icon: Users,
      text: `${list.collaborators} ${list.collaborators === 1 ? "collaborator" : "collaborators"}`,
    },
    {
      icon: FileStack,
      text: `${list.itemCount} ${list.itemCount === 1 ? "item" : "items"}`,
    },
  ].filter((fact) => !!fact);

  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gray-400">
      {facts.map(({ icon: Icon, text }) => (
        <li key={text} className="flex items-center gap-1.5">
          <Icon aria-hidden="true" className="h-3.5 w-3.5" />
          {text}
        </li>
      ))}
    </ul>
  );
}
