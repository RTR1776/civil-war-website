import { Suspense, lazy } from "react";

export default function dynamic(load, { loading: Loading }) {
  const Component = lazy(load);
  return function StandaloneField(props) {
    return <Suspense fallback={<Loading />}><Component {...props} /></Suspense>;
  };
}
