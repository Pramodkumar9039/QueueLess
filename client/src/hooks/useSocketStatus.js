import { useSyncExternalStore } from "react";
import {
  getSocketStatus,
  subscribeSocketStatus,
} from "../socket";

const useSocketStatus = () =>
  useSyncExternalStore(
    subscribeSocketStatus,
    getSocketStatus,
    getSocketStatus
  );

export default useSocketStatus;
