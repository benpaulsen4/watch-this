import { TMDBContent } from "../content-status/types";
import { ContentTypeEnum, ListTypeEnum, PermissionLevelEnum } from "../db";
import type { ListAccess, MemberAccess } from "./access";

export interface ListItem extends TMDBContent {
  listItemId: string;
  createdAt: string;
}

/** What the owner and members see. */
export interface MemberList {
  access: MemberAccess;
  id: string;
  name: string;
  description: string | null;
  listType: ListTypeEnum;
  isPublic: boolean;
  isArchived: boolean;
  syncWatchStatus: boolean;
  ownerId: string;
  ownerUsername: string;
  ownerProfilePictureUrl: string | null;
  createdAt: string;
  updatedAt: string;
  itemCount: number;
  collaborators: number;
}

/** What everyone else sees of a public list. Says nothing about its members. */
export interface PublicList {
  access: Exclude<ListAccess, MemberAccess>;
  name: string;
  description: string | null;
  listType: ListTypeEnum;
  itemCount: number;
  ownerUsername: string;
}

export type GetListResponse = MemberList | PublicList;

export interface GetListItemsResponse {
  items: ListItem[];
}

export interface ListListsResponse {
  id: string;
  name: string;
  description: string | null;
  listType: string;
  isPublic: boolean;
  isArchived: boolean;
  syncWatchStatus: boolean;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
  itemCount: number;
  collaborators: number;
  posterPaths: string[];
}

export interface CreateListInput {
  name: string;
  description?: string | null;
  listType?: ListTypeEnum;
  isPublic?: boolean;
  syncWatchStatus?: boolean;
}

export interface UpdateListInput {
  name?: string;
  description?: string | null;
  listType?: ListTypeEnum;
  isPublic?: boolean;
  isArchived?: boolean;
  syncWatchStatus?: boolean;
}

export interface DeleteResponse {
  message: string;
}

export interface CreateListItemInput {
  tmdbId: number;
  contentType: ContentTypeEnum;
}

export interface ListItemRow {
  id: string;
  listId: string;
  tmdbId: number;
  contentType: ContentTypeEnum;
  createdAt: string;
}

export interface ContentListEntry {
  listId: string;
  itemId: string;
}

export interface Collaborator {
  id: string;
  userId: string;
  username: string;
  profilePictureUrl?: string | null;
  permissionLevel: PermissionLevelEnum;
  createdAt: string;
}

export interface CreateCollaboratorInput {
  username: string;
  permissionLevel: PermissionLevelEnum;
}

export interface UpdateCollaboratorInput {
  permissionLevel: PermissionLevelEnum;
}

export interface ListInvite {
  id: string;
  url: string;
  permissionLevel: PermissionLevelEnum;
  maxUses: number;
  uses: number;
  expiresAt: string;
}

export type InvitePreview =
  | { state: "invalid" }
  | { state: "member"; listId: string }
  | {
      state: "open";
      permissionLevel: PermissionLevelEnum;
      listName: string;
      ownerUsername: string;
      ownerProfilePictureUrl: string | null;
      syncWatchStatus: boolean;
      itemCount: number;
      /** Members plus the owner. */
      peopleCount: number;
      posterPaths: string[];
    };

export type OpenInvite = Extract<InvitePreview, { state: "open" }>;

export interface CreateInviteInput {
  permissionLevel: PermissionLevelEnum;
  maxUses: number;
}

export interface ListCollaboratorsResponse {
  collaborators: Collaborator[];
}

export interface UpdateCollaboratorsResponse {
  collaborator: Collaborator;
  message: string;
}
