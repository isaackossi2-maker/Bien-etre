import PostFeed from "../../components/PostFeed";

export default function UserDashboard() {
  return (
    <div>
      <PostFeed canPublish={false} />
    </div>
  );
}
